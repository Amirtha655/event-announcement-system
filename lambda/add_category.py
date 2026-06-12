import json
import os
import re
import boto3
from botocore.exceptions import ClientError

dynamodb = boto3.resource('dynamodb')
TABLE_NAME = os.environ.get('CATEGORIES_TABLE', 'Categories')
ADMIN_KEY  = os.environ.get('ADMIN_KEY', '')

# Allow letters, digits, spaces, and basic punctuation. Length 2..40.
NAME_RE = re.compile(r'^[A-Za-z0-9][A-Za-z0-9 &\-]{1,39}$')

CORS_HEADERS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type'
}


def lambda_handler(event, context):
    """Admin-only: adds a new category. Body: {name, adminKey}."""
    try:
        body      = json.loads(event.get('body', '{}'))
        name      = (body.get('name') or '').strip()
        admin_key = body.get('adminKey', '')

        if not ADMIN_KEY or admin_key != ADMIN_KEY:
            return _resp(401, {'message': 'Unauthorized'})
        if not NAME_RE.match(name):
            return _resp(400, {'message': 'Invalid category name'})

        try:
            dynamodb.Table(TABLE_NAME).put_item(
                Item={'name': name},
                ConditionExpression='attribute_not_exists(#n)',
                ExpressionAttributeNames={'#n': 'name'}
            )
            return _resp(200, {'message': f'Category "{name}" added'})
        except ClientError as ce:
            if ce.response['Error']['Code'] == 'ConditionalCheckFailedException':
                return _resp(409, {'message': 'Category already exists'})
            raise

    except Exception as e:
        return _resp(500, {'message': str(e)})


def _resp(status, body):
    return {'statusCode': status, 'headers': CORS_HEADERS, 'body': json.dumps(body)}
