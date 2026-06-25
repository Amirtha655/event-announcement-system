import json
import os
import boto3
from datetime import datetime

dynamodb = boto3.resource('dynamodb')
TABLE_NAME = os.environ.get('ATTENDEES_TABLE', 'Attendees')

CORS_HEADERS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type'
}


def lambda_handler(event, context):
    """Records an attendee's RSVP status for an event.

    Body: { eventId, email, status }  where status is 'going' | 'notgoing'
    (defaults to 'going'). Upsert — a user can set or switch their choice, and
    the latest status is stored so the organizer dashboard reflects it.
    """
    try:
        body     = json.loads(event.get('body', '{}'))
        event_id = body.get('eventId', '').strip()
        email    = body.get('email', '').strip()
        status   = (body.get('status') or 'going').strip().lower()
        if status not in ('going', 'notgoing'):
            status = 'going'

        if not event_id:
            return _resp(400, {'message': 'eventId is required'})
        if not email or '@' not in email:
            return _resp(400, {'message': 'Valid email is required'})

        dynamodb.Table(TABLE_NAME).put_item(
            Item={
                'eventId':  event_id,
                'email':    email,
                'status':   status,
                'rsvpedAt': datetime.utcnow().isoformat()
            }
        )

        msg = "You're in! See you there." if status == 'going' else "Thanks — marked as not attending."
        return _resp(200, {'message': msg, 'status': status})

    except Exception as e:
        return _resp(500, {'message': str(e)})


def _resp(status, body):
    return {'statusCode': status, 'headers': CORS_HEADERS, 'body': json.dumps(body)}
