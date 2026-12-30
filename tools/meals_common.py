def valid_estimate(obj):
    fields=['kcal','protein','low','high']
    if not all(type(obj.get(k)) in [int,float] and 0<=obj[k]<=15000 for k in fields) or not (obj['low']<=obj['kcal']<=obj['high'] and obj['protein']<=1000):
        raise ValueError('分析结果数值或范围有误')
    out={k:obj[k] for k in fields}
    out['reason']=str(obj.get('reason',''))[:600]
    return out
