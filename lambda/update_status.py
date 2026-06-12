import os
import boto3
from datetime import datetime
from zoneinfo import ZoneInfo
from botocore.exceptions import ClientError

dynamodb = boto3.resource('dynamodb')
TABLE_NAME = os.environ.get('EVENTS_TABLE', 'Events')


def lambda_handler(event, context):
    """Daily cron: scans Events and flips status based on today's date (Asia/Kolkata)."""
    today  = datetime.now(ZoneInfo('Asia/Kolkata')).date()
    table  = dynamodb.Table(TABLE_NAME)
    items  = table.scan().get('Items', [])

    updated = 0
    skipped = 0
    errors  = 0

    for item in items:
        event_id = item.get('eventId')
        raw_date = item.get('date', '')
        current  = item.get('status', 'upcoming')

        try:
            ev_date = datetime.strptime(raw_date, '%Y-%m-%d').date()
        except (ValueError, TypeError):
            skipped += 1
            continue

        if ev_date > today:
            expected = 'upcoming'
        elif ev_date == today:
            expected = 'ongoing'
        else:
            expected = 'completed'

        if expected == current:
            skipped += 1
            continue

        try:
            table.update_item(
                Key={'eventId': event_id},
                UpdateExpression='SET #s = :v',
                ConditionExpression='#s = :current',
                ExpressionAttributeNames={'#s': 'status'},
                ExpressionAttributeValues={':v': expected, ':current': current}
            )
            updated += 1
        except ClientError:
            # Someone else changed it between scan and update — fine, will pick up next sweep.
            errors += 1

    summary = f'Status sweep complete — updated={updated} skipped={skipped} errors={errors}'
    print(summary)
    return {'statusCode': 200, 'body': summary}
