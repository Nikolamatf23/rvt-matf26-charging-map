import os
from functools import cache

import boto3

dynamodb = boto3.resource("dynamodb")

# tabela punjaca
table = dynamodb.Table(os.environ["TABLE_NAME"])

# tabela sa report-ovima
reports_table = dynamodb.Table(os.environ["REPORTS_TABLE"])


# svako ko importuje db.py bi pristupio sqs-u tj pokusao i onda ako nema 
# odgovarajuce IAM dozvole puklo bi mu
# ovako to resavamo 
# pravimo funkciju koju moramo ekplicitno pozvati da bismo imali pristup sqs-u
# kesiramo sta funkcija vraca da kad opet pozovemo ne moramo da cekamo zbog mreznog zahteva
@cache
def get_reports_queue():
    sqs = boto3.resource("sqs")
    return sqs.get_queue_by_name(QueueName=os.environ["REPORTS_QUEUE_NAME"])
