import json
import os
import boto3
from decimal import Decimal

dynamodb = boto3.resource('dynamodb')
TABLE_NAME = os.environ.get('EVENTS_TABLE', 'Events')

CORS_HEADERS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type'
}


def lambda_handler(event, context):
    """Returns all events sorted newest-first."""
    try:
        items = dynamodb.Table(TABLE_NAME).scan().get('Items', [])
        items.sort(key=lambda x: x.get('createdAt', ''), reverse=True)
        return {
            'statusCode': 200,
            'headers': CORS_HEADERS,
            'body': json.dumps(items, default=_decimal_default)
        }
    except Exception as e:
        return {
            'statusCode': 500,
            'headers': CORS_HEADERS,
            'body': json.dumps({'message': str(e)})
        }


def _decimal_default(obj):
    if isinstance(obj, Decimal):
        return int(obj) if obj % 1 == 0 else float(obj)
    raise TypeError
