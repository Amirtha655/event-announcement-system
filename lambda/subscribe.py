import json
import os
import boto3

sns = boto3.client('sns')
SNS_TOPIC_ARN = os.environ.get('SNS_TOPIC_ARN', '')

CORS_HEADERS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type'
}


def lambda_handler(event, context):
    """Subscribes an email to the SNS topic, optionally filtered by category."""
    try:
        body     = json.loads(event.get('body', '{}'))
        email    = body.get('email', '').strip()
        category = (body.get('category') or '').strip()

        if not email or '@' not in email:
            return _resp(400, {'message': 'Invalid email address'})

        kwargs = {
            'TopicArn': SNS_TOPIC_ARN,
            'Protocol': 'email',
            'Endpoint': email
        }

        # Category-based filter (Feature 3). Empty/missing = receive all events.
        if category and category.lower() != 'all':
            kwargs['Attributes'] = {
                'FilterPolicy': json.dumps({'category': [category]})
            }

        sns.subscribe(**kwargs)

        return _resp(200, {'message': f'Confirmation email sent to {email}. Please check your inbox!'})

    except Exception as e:
        return _resp(500, {'message': str(e)})


def _resp(status, body):
    return {'statusCode': status, 'headers': CORS_HEADERS, 'body': json.dumps(body)}
