import json
import os
import boto3

sns = boto3.client('sns')
SNS_TOPIC_ARN = os.environ.get('SNS_TOPIC_ARN', '')


def lambda_handler(event, context):
    """Triggered by EventBridge Scheduler 1 day before an event; emails all subscribers."""
    title = event.get('title', 'An upcoming event')
    date  = event.get('date', '')

    sns.publish(
        TopicArn=SNS_TOPIC_ARN,
        Subject=f'Reminder: {title} is tomorrow!',
        Message=f"""
REMINDER — Tomorrow's Event

Title: {title}
Date: {date}

Don't miss it! Check the Event Hub for full details.
        """
    )
    return {'statusCode': 200, 'body': 'Reminder sent'}
