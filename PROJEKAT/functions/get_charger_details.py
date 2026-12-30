import time

from boto3.dynamodb.conditions import Key

from functions.db import reports_table, table
from functions.responses import json_response


# 72h u milisekundama
REPORT_MAX_AGE = 72 * 60 * 60 * 1000


def get_recent_reports(charger_id):
    # uzimamo samo report-ove koji su stigli u poslednja 72h
    cutoff = int(time.time() * 1000) - REPORT_MAX_AGE

    # milisekunda nakon cutoff momenta 
    min_time = cutoff + 1

    # donja granica za pretragu po sortKey-u
    min_report_key = f"{min_time}#"

    # trazimo najnovije 3 prijave tj 3 report-a naseg punjaca
    result = reports_table.query(
        KeyConditionExpression=(
            Key("chargerId").eq(charger_id) &
            Key("reportKey").gte(min_report_key)
        ),
        # ovim kazemo da hocemo da nam se DynamoDB rezultat vrati
        # u obrnutom redosledu prema sortKey-u
        ScanIndexForward=False,
        Limit=3
    )

    # Ako nema prijava, Items je prazna lista.
    return result["Items"]


def handler(event, context):

    params = event.get("queryStringParameters") or {}

    # sa putanje izvlacimo vrednost charger_id-a npr =5
    charger_id = params.get("chargerId")

    if not charger_id:
        return json_response(400, {"error" : "Nedostaje ID punjaca"})

    # dohvatimo punjac koji nam treba iz baze
    result = table.get_item(Key = {"chargerId" : charger_id})

    # da bismo mogli da direktno pristupimo informacijama za taj punjac
    # pored tih informacija bismo dobili neke druge, nama nevazne pa smo zato
    # dohvatili deo koje nam je bitan sa get("Item")
    charger = result.get("Item")

    if not charger:
        return json_response(404, {"error" : "punjac nije pronadjen"})
    
    # pored vise informacija dodajemo i informacije za prijave
    charger["recentReports"] = get_recent_reports(charger_id)

    return json_response(200, charger)
