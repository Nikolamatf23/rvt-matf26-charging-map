import json
import time
import uuid

from botocore.exceptions import BotoCoreError, ClientError

from functions.db import get_reports_queue, table
from functions.responses import json_response


REPORT_TYPES = {"broken", "working", "occupied"}


def handler(event, context):

    # ucitavamo body iz POST-a
    try:
        body = json.loads(event.get("body") or "{}")
    except (json.JSONDecodeError, TypeError):
        return json_response(400, {
            "error": "Neispravan JSON format."
        })

    charger_id = body.get("chargerId")
    report_type = body.get("reportType")
    description = body.get("description", "")

    # proveravamo da li su chargerId reportType i description ispravnih tipova
    
    if not isinstance(charger_id, str) or not charger_id.strip():
        return json_response(400, {
            "error": "Nedostaje ID punjača."
        })

    charger_id = charger_id.strip()

    if not isinstance(report_type, str) or report_type not in REPORT_TYPES:
        return json_response(400, {
            "error": "Neispravan tip prijave."
        })

    if not isinstance(description, str) or len(description) > 500:
        return json_response(400, {
            "error": "Opis mora biti tekst do 500 karaktera."
        })

    # proveravamo da li takav id punjaca uopste postoji

    result = table.get_item(
        Key={"chargerId": charger_id}
    )

    if "Item" not in result:
        return json_response(404, {
            "error": "Punjač nije pronađen."
        })

    # pravimo id same prijave tako da bude jedinstevn
    report_id = str(uuid.uuid4())

    # vreme kreiranja prijave
    created_at = int(time.time() * 1000)

    report = {
        "reportId": report_id,
        "chargerId": charger_id,
        "reportType": report_type,
        "description": description.strip(),
        "createdAtMs": created_at
    }

    try:
        #saljemo report u queue na obradu
        reports_queue = get_reports_queue()
        reports_queue.send_message(
            MessageBody=json.dumps(report, ensure_ascii=False)
        )

    #clientError - tabela ne postoji, lambda nema odgovarajuce IAM dozvole
    # BotoCoreError - problem na strani SDK-a
    except (BotoCoreError, ClientError):
        return json_response(503, {
            "error": "Slanje prijave trenutno nije moguće."
        })

    return json_response(202, {
        "message": "Prijava je uspešno poslata na obradu.",
        "reportId": report_id
    })
