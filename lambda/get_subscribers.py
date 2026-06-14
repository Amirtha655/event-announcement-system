import json
import os
import boto3

sns = boto3.client('sns')

SNS_TOPIC_ARN = os.environ.get('SNS_TOPIC_ARN', '')
ADMIN_KEY     = os.environ.get('ADMIN_KEY', '')

CORS_HEADERS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type'
}


def lambda_handler(event, context):
    """Admin-only: lists every subscriber with their category filter + status.

    Query: ?adminKey=<key>. Returns:
      { "subscribers": [ {email, categories:[...], status} ], "count": N }
    A subscriber with no filter policy receives all events -> categories ['All'].
    """
    try:
        params = event.get('queryStringParameters') or {}
        if not ADMIN_KEY or params.get('adminKey') != ADMIN_KEY:
            return _resp(401, {'message': 'Unauthorized'})

        subscribers = []
        next_token  = None

        while True:
            kwargs = {'TopicArn': SNS_TOPIC_ARN}
            if next_token:
                kwargs['NextToken'] = next_token
            page = sns.list_subscriptions_by_topic(**kwargs)

            for sub in page.get('Subscriptions', []):
                arn    = sub['SubscriptionArn']
                email  = sub['Endpoint']
                pending = arn in ('PendingConfirmation', 'Deleted')
                status = 'pending' if pending else 'confirmed'

                categories = ['All']
                if not pending:
                    try:
                        attrs = sns.get_subscription_attributes(
                            SubscriptionArn=arn
                        ).get('Attributes', {})
                        fp = attrs.get('FilterPolicy')
                        if fp:
                            policy = json.loads(fp)
                            cats = policy.get('category')
                            if cats:
                                categories = cats
                    except Exception:
                        pass   # fall back to 'All'

                subscribers.append({
                    'email':      email,
                    'categories': categories,
                    'status':     status
                })

            next_token = page.get('NextToken')
            if not next_token:
                break

        # Confirmed first, then alphabetical
        subscribers.sort(key=lambda s: (s['status'] != 'confirmed', s['email'].lower()))

        return _resp(200, {'subscribers': subscribers, 'count': len(subscribers)})

    except Exception as e:
        return _resp(500, {'message': str(e)})


def _resp(status, body):
    return {'statusCode': status, 'headers': CORS_HEADERS, 'body': json.dumps(body)}
