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
            if sub['Endpoint'] != email:
                continue

            arn = sub['SubscriptionArn']

            # Pending (not yet confirmed) subscriptions have a placeholder ARN and
            # cannot be unsubscribed OR changed. Ask the user to confirm the
            # existing email first (or wait for it to expire) rather than crash.
            if arn in ('PendingConfirmation', 'Deleted'):
                return _resp(200, {'message': f'You already have a pending subscription for {email}. Please check your inbox and click the confirmation link first.'})

            # list_* doesn't return the FilterPolicy, so fetch it to compare
            attrs       = sns.get_subscription_attributes(SubscriptionArn=arn).get('Attributes', {})
            current_fp  = attrs.get('FilterPolicy')   # JSON string or None
            desired_fp  = new_attrs.get('FilterPolicy')

            if _same_policy(current_fp, desired_fp):
                # Already subscribed with same filter — idempotent success
                return _resp(200, {'message': f'You are already subscribed to {email} with this filter.'})

            # Filter changed — remove the confirmed subscription, then resubscribe below
            sns.unsubscribe(SubscriptionArn=arn)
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


def _same_policy(current_fp, desired_fp):
    """Compare two FilterPolicy JSON strings (or None) regardless of key order."""
    cur = json.loads(current_fp) if current_fp else None
    des = json.loads(desired_fp) if desired_fp else None
    return cur == des


def _resp(status, body):
    return {'statusCode': status, 'headers': CORS_HEADERS, 'body': json.dumps(body)}
