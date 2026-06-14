import json
import os
import boto3
from botocore.exceptions import ClientError

dynamodb = boto3.resource('dynamodb')

TABLE_NAME = os.environ.get('EVENTS_TABLE', 'Events')
ADMIN_KEY  = os.environ.get('ADMIN_KEY', '')

# Fields the admin is allowed to edit
EDITABLE = ['title', 'date', 'description', 'status', 'categories']

CORS_HEADERS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type'
}


def lambda_handler(event, context):
    """Admin-only: updates an existing event.

    Body: { eventId, adminKey, title?, date?, description?, status?, categories? }
    Only the provided fields are changed.
    """
    try:
        body = json.loads(event.get('body', '{}'))

        if not ADMIN_KEY or body.get('adminKey') != ADMIN_KEY:
            return _resp(401, {'message': 'Unauthorized'})

        event_id = (body.get('eventId') or '').strip()
        if not event_id:
            return _resp(400, {'message': 'eventId is required'})

        # Collect only the provided editable fields
        updates = {}
        for key in EDITABLE:
            if key in body and body[key] is not None:
                updates[key] = body[key]

        if 'categories' in updates:
            cats = updates['categories']
            if not isinstance(cats, list) or not cats:
                updates['categories'] = ['General']

        if not updates:
            return _resp(400, {'message': 'No fields to update'})

        # Build UpdateExpression with aliased names (date/status are reserved words)
        set_parts   = []
        expr_names  = {}
        expr_values = {}
        for i, (k, v) in enumerate(updates.items()):
            set_parts.append(f'#f{i} = :v{i}')
            expr_names[f'#f{i}']  = k
            expr_values[f':v{i}'] = v

        try:
            dynamodb.Table(TABLE_NAME).update_item(
                Key={'eventId': event_id},
                UpdateExpression='SET ' + ', '.join(set_parts),
                ExpressionAttributeNames=expr_names,
                ExpressionAttributeValues=expr_values,
                ConditionExpression='attribute_exists(eventId)'
            )
        except ClientError as ce:
            if ce.response['Error']['Code'] == 'ConditionalCheckFailedException':
                return _resp(404, {'message': 'Event not found'})
            raise

        return _resp(200, {'message': 'Event updated successfully', 'eventId': event_id})

    except Exception as e:
        return _resp(500, {'message': str(e)})


def _resp(status, body):
    return {'statusCode': status, 'headers': CORS_HEADERS, 'body': json.dumps(body)}
