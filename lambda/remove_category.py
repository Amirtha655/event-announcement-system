import json
import os
import boto3

dynamodb = boto3.resource('dynamodb')
TABLE_NAME = os.environ.get('CATEGORIES_TABLE', 'Categories')
ADMIN_KEY  = os.environ.get('ADMIN_KEY', '')

CORS_HEADERS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type'
}


def lambda_handler(event, context):
    """Admin-only: removes a category. Body: {name, adminKey}. 'General' is protected."""
    try:
        body      = json.loads(event.get('body', '{}'))
        name      = (body.get('name') or '').strip()
        admin_key = body.get('adminKey', '')

        if not ADMIN_KEY or admin_key != ADMIN_KEY:
            return _resp(401, {'message': 'Unauthorized'})
        if not name:
            return _resp(400, {'message': 'Category name is required'})
        if name == 'General':
            return _resp(400, {'message': '"General" is the default and cannot be removed'})

        dynamodb.Table(TABLE_NAME).delete_item(Key={'name': name})
        return _resp(200, {'message': f'Category "{name}" removed'})

    except Exception as e:
        return _resp(500, {'message': str(e)})


def _resp(status, body):
    return {'statusCode': status, 'headers': CORS_HEADERS, 'body': json.dumps(body)}
