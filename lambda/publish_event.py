import json
import os
import uuid
import boto3
from datetime import datetime, timedelta

sns       = boto3.client('sns')
dynamodb  = boto3.resource('dynamodb')
scheduler = boto3.client('scheduler')

SNS_TOPIC_ARN   = os.environ.get('SNS_TOPIC_ARN', '')
TABLE_NAME      = os.environ.get('EVENTS_TABLE', 'Events')
REMINDER_LAMBDA = os.environ.get('REMINDER_LAMBDA_ARN', '')
SCHEDULER_ROLE  = os.environ.get('SCHEDULER_ROLE_ARN', '')

CORS_HEADERS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type'
}


def lambda_handler(event, context):
    """Saves an event, broadcasts via SNS (filtered by category), and schedules a reminder."""
    try:
        body        = json.loads(event.get('body', '{}'))
        title       = body.get('title', '').strip()
        date        = body.get('date', '').strip()   # YYYY-MM-DD
        description = body.get('description', '').strip()
        status      = body.get('status', 'upcoming')
        categories  = body.get('categories') or ['General']
        if not isinstance(categories, list) or not categories:
            categories = ['General']

        if not title or not date:
            return _resp(400, {'message': 'Title and date are required'})

        event_id   = str(uuid.uuid4())
        created_at = datetime.utcnow().isoformat()

        # 1) Persist
        dynamodb.Table(TABLE_NAME).put_item(Item={
            'eventId':     event_id,
            'title':       title,
            'date':        date,
            'description': description,
            'status':      status,
            'categories':  categories,
            'createdAt':   created_at
        })

        # 2) Broadcast — message attribute lets SNS filter to matching subscribers
        sns.publish(
            TopicArn=SNS_TOPIC_ARN,
            Subject=f'New Event: {title}',
            Message=f"""
NEW EVENT ANNOUNCED!

Title: {title}
Date: {date}
Categories: {', '.join(categories)}
Description: {description}

Visit the Event Hub for full details.
            """,
            MessageAttributes={
                'category': {
                    'DataType': 'String.Array',
                    'StringValue': json.dumps(categories)
                }
            }
        )

        # 3) Schedule a reminder for 1 day before the event (9 AM IST)
        if REMINDER_LAMBDA and SCHEDULER_ROLE:
            try:
                event_date    = datetime.strptime(date, '%Y-%m-%d')
                reminder_date = event_date - timedelta(days=1)
                if reminder_date > datetime.utcnow():
                    schedule_time = reminder_date.strftime('%Y-%m-%dT09:00:00')
                    scheduler.create_schedule(
                        Name=f'reminder-{event_id}',
                        ScheduleExpression=f'at({schedule_time})',
                        ScheduleExpressionTimezone='Asia/Kolkata',
                        FlexibleTimeWindow={'Mode': 'OFF'},
                        Target={
                            'Arn':     REMINDER_LAMBDA,
                            'RoleArn': SCHEDULER_ROLE,
                            'Input':   json.dumps({'title': title, 'date': date})
                        },
                        ActionAfterCompletion='DELETE'
                    )
            except Exception as sched_err:
                print(f'Scheduler warning: {sched_err}')

        return _resp(200, {'message': 'Event created and subscribers notified!', 'eventId': event_id})

    except Exception as e:
        return _resp(500, {'message': str(e)})


def _resp(status, body):
    return {'statusCode': status, 'headers': CORS_HEADERS, 'body': json.dumps(body)}
