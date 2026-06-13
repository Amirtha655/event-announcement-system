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

        # Build new subscription attributes
        new_attrs = {}
        if category and category.lower() != 'all':
            new_attrs['FilterPolicy'] = json.dumps({'category': [category]})

        # Check if subscription already exists — unsubscribe first if attributes differ
        subs = sns.list_subscriptions_by_topic(TopicArn=SNS_TOPIC_ARN).get('Subscriptions', [])
        for sub in subs:
            if sub['Endpoint'] == email:
                # Check if attributes match
                current_attrs = sub.get('Attributes', {})
                if new_attrs.get('FilterPolicy') != current_attrs.get('FilterPolicy'):
                    sns.unsubscribe(SubscriptionArn=sub['SubscriptionArn'])
                else:
                    # Already subscribed with same filter — idempotent success
                    return _resp(200, {'message': f'You are already subscribed with this filter. Confirmation email sent to {email}.'})
                break

        # Subscribe with new attributes
        kwargs = {
            'TopicArn': SNS_TOPIC_ARN,
            'Protocol': 'email',
            'Endpoint': email
        }
        if new_attrs:
            kwargs['Attributes'] = new_attrs

        sns.subscribe(**kwargs)

        return _resp(200, {'message': f'Confirmation email sent to {email}. Please check your inbox!'})

    except Exception as e:
        return _resp(500, {'message': str(e)})


def _resp(status, body):
    return {'statusCode': status, 'headers': CORS_HEADERS, 'body': json.dumps(body)}
