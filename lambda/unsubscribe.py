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
    """Unsubscribe an email from a category (or entirely).

    Body: { email, category }.
    - If the subscriber has no filter policy (gets ALL events) OR the category
      is their only one, the whole subscription is removed (sns.unsubscribe).
    - Otherwise the category is dropped from the FilterPolicy via
      set_subscription_attributes, so they keep getting their other categories.
    Idempotent: returns 200 even if nothing matched.
    """
    try:
        body     = json.loads(event.get('body', '{}'))
        email    = (body.get('email') or '').strip()
        category = (body.get('category') or '').strip()

        if not email or '@' not in email:
            return _resp(400, {'message': 'Invalid email address'})
        if not category:
            return _resp(400, {'message': 'Category is required'})

        # Find this email's subscription on the topic
        sub = _find_subscription(email)
        if not sub:
            return _resp(200, {'message': 'You are not subscribed (nothing to do).'})

        arn = sub['SubscriptionArn']
        if arn in ('PendingConfirmation', 'Deleted'):
            return _resp(200, {'message': 'Subscription is still pending — nothing to remove.'})

        # Read the current filter policy
        attrs = sns.get_subscription_attributes(SubscriptionArn=arn).get('Attributes', {})
        fp = attrs.get('FilterPolicy')

        # No filter = "All" subscriber. Removing one category means stop everything.
        if not fp:
            sns.unsubscribe(SubscriptionArn=arn)
            return _resp(200, {'message': f'Unsubscribed {email} from all notifications.'})

        policy = json.loads(fp)
        cats   = policy.get('category', [])

        if category not in cats:
            return _resp(200, {'message': f'You were not subscribed to "{category}".'})

        remaining = [c for c in cats if c != category]

        if not remaining:
            # That was their only category -> remove the subscription entirely
            sns.unsubscribe(SubscriptionArn=arn)
            return _resp(200, {'message': f'Unsubscribed {email} from "{category}".'})

        # Otherwise keep the subscription but narrow the filter
        sns.set_subscription_attributes(
            SubscriptionArn=arn,
            AttributeName='FilterPolicy',
            AttributeValue=json.dumps({'category': remaining})
        )
        return _resp(200, {'message': f'Unsubscribed from "{category}". Still subscribed to: {", ".join(remaining)}.'})

    except Exception as e:
        return _resp(500, {'message': str(e)})


def _find_subscription(email):
    """Return the subscription dict for this email on the topic, or None."""
    next_token = None
    while True:
        kwargs = {'TopicArn': SNS_TOPIC_ARN}
        if next_token:
            kwargs['NextToken'] = next_token
        page = sns.list_subscriptions_by_topic(**kwargs)
        for sub in page.get('Subscriptions', []):
            if sub.get('Endpoint') == email:
                return sub
        next_token = page.get('NextToken')
        if not next_token:
            return None


def _resp(status, body):
    return {'statusCode': status, 'headers': CORS_HEADERS, 'body': json.dumps(body)}
