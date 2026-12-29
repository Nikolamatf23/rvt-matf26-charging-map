from boto3.dynamodb.conditions import Key

from functions.db import table
from functions.responses import json_response
from functions.towns import normalize_town


def handler(event, context):
    # TODO: read ?town=... from event["queryStringParameters"] (it is None when there are no parameters)
    #       and normalize it exactly the way sync_chargers did when writing.
    # TODO: Query the table's GSI for that town. Not a Scan: it would read the whole table.
    # TODO: return json_response(200, {...}) with the chargers and how many there are
    town = normalize_town((event.get("queryStringParameters") or {}).get("town"))
    # za ovu funkcionalnost smo dodali jos u serverless kod action i dynamodb:Scan
    if not town:
        result = table.scan()
    else:
        result = table.query(IndexName="town-index", KeyConditionExpression=Key('town').eq(town))
    print(f"Town {town!r} Count: {result['Count']} ScannedCount: {result['ScannedCount']}")

    # izostavljamo detaljnije informacija na osnovni zahtev
    # tek ako kliknemo na "vise informacija" tek onda vidimo vise informacija
    for charger in result["Items"]:
        charger.pop("usageCost", None)
        charger.pop("operator", None)
        charger.pop("status", None)
        charger.pop("connections", None)

    return json_response(200, {"town":town, 'count': result["Count"], "chargers" : result["Items"]})
