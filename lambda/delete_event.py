import json
import os
import boto3

dynamodb  = boto3.resource('dynamodb')
scheduler = boto3.client('scheduler')
TABLE_NAME = os.environ.get('EVENTS_TABLE', 'Events')

CORS_HEADERS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type'
}


def lambda_handler(event, context):
    """Deletes a single event by id, and cancels its pending reminder schedule."""
    try:
        body     = json.loads(event.get('body', '{}'))
        event_id = body.get('eventId', '').strip()

        if not event_id:
            return _resp(400, {'message': 'eventId is required'})

        dynamodb.Table(TABLE_NAME).delete_item(Key={'eventId': event_id})

        # Cancel the reminder schedule created at publish time (named
        # 'reminder-<eventId>'). It may not exist if it already fired or was
        # never created — ignore that case.
        try:
            scheduler.delete_schedule(Name=f'reminder-{event_id}')
        except scheduler.exceptions.ResourceNotFoundException:
            pass
        except Exception as sched_err:
            print(f'Scheduler cleanup warning: {sched_err}')

        return _resp(200, {'message': 'Event deleted successfully'})

    except Exception as e:
        return _resp(500, {'message': str(e)})


def _resp(status, body):
    return {'statusCode': status, 'headers': CORS_HEADERS, 'body': json.dumps(body)}
