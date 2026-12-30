import json
import time

from botocore.exceptions import ClientError

from functions.db import reports_table


# maks starost prijave-reporta
REPORT_MAX_AGE = 72 * 60 * 60 * 1000


def handler(event, context):

    # prolazimo kroz sve prijave iz sqs-a
    for record in event["Records"]:

        # uzimamo samu poruku koju smo napravili u submit_report
        report = json.loads(record["body"])

        charger_id = report["chargerId"]
        report_id = report["reportId"]
        created_at = report["createdAtMs"]
        current_time = int(time.time() * 1000)

        # prijave koje su nastale pre 72 sata, njih odbacujemo
        if current_time - created_at >= REPORT_MAX_AGE:
            continue

        # formiramo sort key tako sto kombinujemo vreme prijave i id-a
        report_key = f"{created_at:013d}#{report_id}"

        # pravimo item za upis
        item = {
            "chargerId": charger_id,
            "reportKey": report_key,
            "reportId": report_id,
            "reportType": report["reportType"],
            "description": report.get("description", ""),
            "createdAtMs": created_at
        }

        try:
            # upisujemo u samu tabelu
            reports_table.put_item(
                Item=item,
                ConditionExpression="attribute_not_exists(reportKey)"
            )

            print(f"Upisana prijava {report_id}")

            #clientError - tabela ne postoji, lambda nema odgovarajuce IAM dozvole
    #              uslov koji smo postavili za upis nije ispunjen
        except ClientError as error:

            if error.response["Error"]["Code"] == "ConditionalCheckFailedException":
                print(f"Prijava {report_id} vec postoji")
                continue

            # Ostale greske prosledjujemo kako bi se obrada ponovila
            raise