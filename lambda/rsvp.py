import json
import os
import boto3
from datetime import datetime
from botocore.exceptions import ClientError

dynamodb = boto3.resource('dynamodb')
TABLE_NAME = os.environ.get('ATTENDEES_TABLE', 'Attendees')

CORS_HEADERS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type'
}


def lambda_handler(event, context):
    """Records an RSVP. Idempotent: re-submitting the same email for the same event is a no-op."""
    try:
        body     = json.loads(event.get('body', '{}'))
        event_id = body.get('eventId', '').strip()
        email    = body.get('email', '').strip()

        if not event_id:
            return _resp(400, {'message': 'eventId is required'})
        if not email or '@' not in email:
            return _resp(400, {'message': 'Valid email is required'})

        table = dynamodb.Table(TABLE_NAME)
        try:
            table.put_item(
                Item={
                    'eventId':    event_id,
                    'email':      email,
                    'rsvpedAt':   datetime.utcnow().isoformat()
                },
                ConditionExpression='attribute_not_exists(email)'
            )
            return _resp(200, {'message': "You're in! See you there.", 'duplicate': False})
        except ClientError as ce:
            if ce.response['Error']['Code'] == 'ConditionalCheckFailedException':
                return _resp(200, {'message': "You've already RSVPed for this event.", 'duplicate': True})
            raise

    except Exception as e:
        return _resp(500, {'message': str(e)})


def _resp(status, body):
    return {'statusCode': status, 'headers': CORS_HEADERS, 'body': json.dumps(body)}
