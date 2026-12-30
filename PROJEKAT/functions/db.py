import os
from functools import cache

import boto3

dynamodb = boto3.resource("dynamodb")

# tabela punjaca
table = dynamodb.Table(os.environ["TABLE_NAME"])

# tabela sa report-ovima
reports_table = dynamodb.Table(os.environ["REPORTS_TABLE"])


# Samo submit_report traži red. Ista instanca Lambde može ponovo da ga koristi.
@cache
def get_reports_queue():
    sqs = boto3.resource("sqs")
    return sqs.get_queue_by_name(QueueName=os.environ["REPORTS_QUEUE_NAME"])
