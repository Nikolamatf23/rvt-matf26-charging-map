from functions.db import table
from functions.responses import json_response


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
    
    return json_response(200, charger)
