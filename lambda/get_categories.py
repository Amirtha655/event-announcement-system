import json
import os
import boto3

dynamodb = boto3.resource('dynamodb')
TABLE_NAME = os.environ.get('CATEGORIES_TABLE', 'Categories')

CORS_HEADERS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type'
}


def lambda_handler(event, context):
    """Returns a sorted list of available category names."""
    try:
        items = dynamodb.Table(TABLE_NAME).scan().get('Items', [])
        names = sorted({item['name'] for item in items if item.get('name')})
        # Always include "General" as a sentinel default
        if 'General' not in names:
            names.insert(0, 'General')
        return {
            'statusCode': 200,
            'headers': CORS_HEADERS,
            'body': json.dumps(names)
        }
    except Exception as e:
        return {
            'statusCode': 500,
            'headers': CORS_HEADERS,
            'body': json.dumps({'message': str(e)})
        }
