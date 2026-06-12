import json
import boto3
from decimal import Decimal

dynamodb = boto3.resource('dynamodb')
TABLE_NAME = 'Feedback'

CORS_HEADERS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type'
}


def lambda_handler(event, context):
    """Returns all feedback items. The frontend aggregates them per eventId."""
    try:
        table = dynamodb.Table(TABLE_NAME)
        items = table.scan().get('Items', [])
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
    # DynamoDB returns numbers as Decimal — convert for JSON serialisation
    if isinstance(obj, Decimal):
        return int(obj) if obj % 1 == 0 else float(obj)
    raise TypeError
