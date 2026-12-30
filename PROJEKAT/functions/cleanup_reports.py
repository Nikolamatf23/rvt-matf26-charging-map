import time

from boto3.dynamodb.conditions import Attr

from functions.db import reports_table


# 72h u milisekundama
REPORT_MAX_AGE = 72 * 60 * 60 * 1000


def handler(event, context):

    # trenutno vreme u milisekundama
    current_time = int(time.time() * 1000)

    # vreme od pre 72 sata
    cutoff = current_time - REPORT_MAX_AGE

    # koliko smo prijava obrisali
    deleted = 0

    # parametri za scan
    scan_params = {
        # pristupamo atributu createdAtMs - vreme kreiranja prijave
        # u poslednja 72 sata
        "FilterExpression": Attr("createdAtMs").lte(cutoff),
        # sta zelimo u odgovoru
        "ProjectionExpression": "chargerId, reportKey"
    }

    # batch_writer je objekat koji nam omogucava upisivanje i brisanje
    with reports_table.batch_writer() as batch:

       # radimo scan dok mozemo
        while True:

            # radimo scan sa parametrima koje smo definisali ranije
            result = reports_table.scan(**scan_params)

            # prolazimo kroz pronadjene prijave/report-ove
            for item in result["Items"]:

                # brisemo prijavu sa slozenim primarnim kljucem
                batch.delete_item(
                    Key={
                        "chargerId": item["chargerId"],
                        "reportKey": item["reportKey"]
                    }
                )

                # azuriramo broj obrisanih
                deleted += 1

            # ako smo zavrsiili i nemamo sta vise da skeniramo
            if not result.get("LastEvaluatedKey"):
                break

            # nastavljamo od mesta gde je prethodni scan zavrsio
            scan_params["ExclusiveStartKey"] = result["LastEvaluatedKey"]

    # ispisujemo broj obrisanih prijava/report-ova
    print(f"Obrisano prijava: {deleted}")

    return {
        "deleted": deleted
    }