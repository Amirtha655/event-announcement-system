import json
import os
import boto3

dynamodb = boto3.resource('dynamodb')
TABLE_NAME = os.environ.get('ATTENDEES_TABLE', 'Attendees')

CORS_HEADERS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type'
}


def lambda_handler(event, context):
    """Returns a {eventId: count} map of people ATTENDING (status == 'going').

    Rows with no 'status' attribute are treated as 'going' for backward
    compatibility with RSVPs recorded before the status field existed.
    """
    try:
        items = dynamodb.Table(TABLE_NAME).scan(
            ProjectionExpression='eventId, #s',
            ExpressionAttributeNames={'#s': 'status'}
        ).get('Items', [])

        counts = {}
        for item in items:
            eid = item.get('eventId')
            if eid and item.get('status', 'going') == 'going':
                counts[eid] = counts.get(eid, 0) + 1

        return {
            'statusCode': 200,
            'headers': CORS_HEADERS,
            'body': json.dumps(counts)
        }
    except Exception as e:
        return {
            'statusCode': 500,
            'headers': CORS_HEADERS,
            'body': json.dumps({'message': str(e)})
        }
