import json
import os
import boto3

dynamodb = boto3.resource('dynamodb')

ATTENDEES_TABLE = os.environ.get('ATTENDEES_TABLE', 'Attendees')
ADMIN_KEY       = os.environ.get('ADMIN_KEY', '')

CORS_HEADERS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type'
}


def lambda_handler(event, context):
    """Admin-only: returns the full attendee list (with RSVP status) per event.

    Query: ?adminKey=<key>. Returns:
      { "attendees": { "<eventId>": [ {"email": "a@x.com", "status": "going"} ] } }
    Rows with no 'status' default to 'going' (backward compat).
    """
    try:
        params = event.get('queryStringParameters') or {}
        if not ADMIN_KEY or params.get('adminKey') != ADMIN_KEY:
            return _resp(401, {'message': 'Unauthorized'})

        table = dynamodb.Table(ATTENDEES_TABLE)
        items = []
        resp  = table.scan()
        items.extend(resp.get('Items', []))
        while 'LastEvaluatedKey' in resp:
            resp = table.scan(ExclusiveStartKey=resp['LastEvaluatedKey'])
            items.extend(resp.get('Items', []))

        grouped = {}
        for it in items:
            eid = it.get('eventId')
            em  = it.get('email')
            if not eid or not em:
                continue
            grouped.setdefault(eid, []).append({
                'email':  em,
                'status': it.get('status', 'going')
            })

        return _resp(200, {'attendees': grouped})

    except Exception as e:
        return _resp(500, {'message': str(e)})


def _resp(status, body):
    return {'statusCode': status, 'headers': CORS_HEADERS, 'body': json.dumps(body)}
