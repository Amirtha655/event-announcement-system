import json
import os
import boto3

dynamodb = boto3.resource('dynamodb')
TABLE_NAME = os.environ.get('EVENTS_TABLE', 'Events')

CORS_HEADERS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type'
}


def lambda_handler(event, context):
    """Deletes a single event by id."""
    try:
        body     = json.loads(event.get('body', '{}'))
        event_id = body.get('eventId', '').strip()

        if not event_id:
            return _resp(400, {'message': 'eventId is required'})

        dynamodb.Table(TABLE_NAME).delete_item(Key={'eventId': event_id})

        return _resp(200, {'message': 'Event deleted successfully'})

    except Exception as e:
        return _resp(500, {'message': str(e)})


def _resp(status, body):
    return {'statusCode': status, 'headers': CORS_HEADERS, 'body': json.dumps(body)}
