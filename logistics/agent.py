import json
import os

import httpx


def explain(result, proposals):
    summary = result["summary"]
    reachable = summary["reachable"]
    isolated = summary["newly_unreachable"]
    observations = [
        (f'{result["scenario_name"]}の想定で、配送可能な地区は{reachable}地区です。',
         f'{result["scenario_name_en"]}: {reachable} reachable {"district" if reachable == 1 else "districts"}.'),
        (f'新たに{isolated}地区が到達不能です。',
         f'{isolated} {"district becomes" if isolated == 1 else "districts become"} unreachable.'),
    ]
    delay = summary["max_delay_minutes"]
    if delay:
        observations.append((f'到達可能な地区では配送時間が最大{delay:g}分増加します。',
                             f'Delivery takes up to {delay:g} min longer in reachable districts.'))
    for proposal in proposals:
        site = proposal["facility"] or "未割当"
        site_en = proposal["facility_en"] or "unassigned"
        unit_en = proposal["unit_en"]
        if proposal["quantity"] == 1 and unit_en in {"meals", "kits"}:
            unit_en = unit_en[:-1]
        observations.append((
            f'{proposal["district"]}の{proposal["item"]}は{proposal["quantity"]:g} {proposal["unit"]}不足します。'
            f'配置先は{site}です（{proposal["reason"]}）。',
            f'{proposal["district"]} is short of {proposal["quantity"]:g} {unit_en} ({proposal["item_en"]}). '
            f'Suggested site: {site_en}. {proposal["reason_en"]}',
        ))

    order = list(range(len(observations)))
    mode = "template"
    model = os.getenv("LOGISTICS_AI_MODEL")
    api_key = os.getenv("OPENAI_API_KEY")
    if model and api_key:
        # The model selects and groups complete, immutable statements. Python renders their values.
        try:
            choices = "\n".join(f"{i}: {ja}" for i, (ja, _) in enumerate(observations))
            response = httpx.post(
                "https://api.openai.com/v1/chat/completions",
                headers={"Authorization": f"Bearer {api_key}"},
                json={"model": model, "response_format": {"type": "json_object"}, "messages": [
                    {"role": "system", "content": (
                        '災害物流の説明を構成します。重要な観測を並べる順でJSON '
                        '{"order":[整数,...]} のみ出力してください。全ての番号を1回ずつ使用し、'
                        '支援配分を判断せず、提示された事実を重要順に並べてください。'
                    )},
                    {"role": "user", "content": choices},
                ]},
                timeout=8,
            )
            response.raise_for_status()
            ranked = json.loads(response.json()["choices"][0]["message"]["content"])["order"]
            if isinstance(ranked, list) and all(type(i) is int for i in ranked) and sorted(ranked) == order:
                order = ranked
                mode = "ai"
        except (httpx.HTTPError, KeyError, ValueError, TypeError, IndexError):
            pass
    return {"mode": mode, "text": "\n".join(observations[i][0] for i in order),
            "text_en": "\n".join(observations[i][1] for i in order)}
