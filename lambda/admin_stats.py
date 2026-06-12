import json
import os
import boto3

dynamodb = boto3.resource('dynamodb')
sns      = boto3.client('sns')

EVENTS_TABLE    = os.environ.get('EVENTS_TABLE',    'Events')
FEEDBACK_TABLE  = os.environ.get('FEEDBACK_TABLE',  'Feedback')
ATTENDEES_TABLE = os.environ.get('ATTENDEES_TABLE', 'Attendees')
SNS_TOPIC_ARN   = os.environ.get('SNS_TOPIC_ARN', '')
ADMIN_KEY       = os.environ.get('ADMIN_KEY', '')

CORS_HEADERS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type'
}


def lambda_handler(event, context):
    """Admin-only: aggregates platform stats. Query: ?adminKey=<key>."""
    try:
        params    = event.get('queryStringParameters') or {}
        admin_key = params.get('adminKey', '')
        if not ADMIN_KEY or admin_key != ADMIN_KEY:
            return _resp(401, {'message': 'Unauthorized'})

        # Subscribers (confirmed only) — cheap via SNS topic attributes
        subscriber_count = 0
        if SNS_TOPIC_ARN:
            attrs = sns.get_topic_attributes(TopicArn=SNS_TOPIC_ARN)['Attributes']
            subscriber_count = int(attrs.get('SubscriptionsConfirmed', 0))

        # Events
        events       = dynamodb.Table(EVENTS_TABLE).scan().get('Items', [])
        event_count  = len(events)
        events.sort(key=lambda x: x.get('createdAt', ''), reverse=True)
        latest_event = events[0]['title'] if events else None

        # Feedback
        feedback     = dynamodb.Table(FEEDBACK_TABLE).scan().get('Items', [])
        review_count = len(feedback)
        ratings      = [int(f.get('rating', 0)) for f in feedback if f.get('rating')]
        avg_rating   = round(sum(ratings) / len(ratings), 1) if ratings else 0

        # RSVPs
        rsvps      = dynamodb.Table(ATTENDEES_TABLE).scan(
            ProjectionExpression='eventId'
        ).get('Items', [])
        rsvp_count = len(rsvps)

        return _resp(200, {
            'subscriberCount': subscriber_count,
            'eventCount':      event_count,
            'latestEvent':     latest_event,
            'reviewCount':     review_count,
            'avgRating':       avg_rating,
            'rsvpCount':       rsvp_count
        })

    except Exception as e:
        return _resp(500, {'message': str(e)})


def _resp(status, body):
    return {'statusCode': status, 'headers': CORS_HEADERS, 'body': json.dumps(body)}
