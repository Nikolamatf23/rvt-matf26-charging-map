import json
import os

import boto3

from functions.db import table
from functions.responses import to_number

s3 = boto3.client("s3")

# ove atribute cemo proslediti frontend-u 
# mi biramo sta cemo da saljemo
PUBLIC_FIELDS = (
    "chargerId", "town", "townRaw", "title", "addressLine1", "postcode",
    "latitude", "longitude", "numberOfPoints", "isRecentlyVerified"
)


def get_web_data():
    towns = set()
    chargers = []
    result = table.scan(ConsistentRead=True)

    # ovde imamo petlju jer moze da se desi da ne mozemo da povucemo
    # sve sa jednim scanom
    while True:
        for item in result["Items"]:
            charger = {}

            for key in PUBLIC_FIELDS:
                if key in item:
                    charger[key] = item[key]

            chargers.append(charger)
            town = item.get("town")

            if town:
                towns.add(town)

        if not result.get("LastEvaluatedKey"):
            break

        result = table.scan(
            ConsistentRead=True,
            ExclusiveStartKey=result["LastEvaluatedKey"]
        )

    return sorted(towns), chargers


def upload_json(key, data):
    body = json.dumps(data, default=to_number, ensure_ascii=False)

    s3.put_object(
        Bucket=os.environ["WEB_BUCKET"],
        Key=key,
        Body=body.encode("utf-8"),
        ContentType="application/json; charset=utf-8",
        CacheControl="no-store"
    )


def handler(event, context):
    towns, chargers = get_web_data()

    upload_json("chargers.json", chargers)
    upload_json("towns.json", towns)

    print(f"Uploaded {len(towns)} towns and {len(chargers)} chargers")

    return {
        "towns": len(towns),
        "chargers": len(chargers)
    }
