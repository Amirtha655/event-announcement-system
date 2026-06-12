import json
import boto3
import uuid
from datetime import datetime

dynamodb = boto3.resource('dynamodb')
TABLE_NAME = 'Feedback'

CORS_HEADERS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type'
}


def lambda_handler(event, context):
    """Stores a single event review (rating 1-5 + optional comment) in DynamoDB."""
    try:
        body     = json.loads(event.get('body', '{}'))
        event_id = body.get('eventId', '').strip()
        comment  = body.get('comment', '').strip()

        # Validate rating is an integer between 1 and 5
        try:
            rating = int(body.get('rating', 0))
        except (TypeError, ValueError):
            rating = 0

        if not event_id:
            return _resp(400, {'message': 'eventId is required'})
        if rating < 1 or rating > 5:
            return _resp(400, {'message': 'rating must be between 1 and 5'})

        table = dynamodb.Table(TABLE_NAME)
        table.put_item(Item={
            'feedbackId': str(uuid.uuid4()),
            'eventId':    event_id,
            'rating':     rating,
            'comment':    comment,
            'createdAt':  datetime.utcnow().isoformat()
        })

        return _resp(200, {'message': 'Feedback submitted successfully'})

    except Exception as e:
        return _resp(500, {'message': str(e)})


def _resp(status, body):
    return {
        'statusCode': status,
        'headers': CORS_HEADERS,
        'body': json.dumps(body)
    }
