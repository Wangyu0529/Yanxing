"""Local inbox and result writer. Run with no arguments to list unanalysed entries."""
import argparse, datetime, json, os, sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from server import INBOX, ID
from tools.meals_common import valid_estimate

def pending(root=INBOX):
    for path in sorted((root/'待分析').glob('*/*/餐次.json')):
        ident=path.parent.name
        if not ID.fullmatch(ident) or (root/'分析结果'/(ident+'.json')).is_file():
            continue
        obj=json.loads(path.read_text())
        if obj.get('id')!=ident: continue
        obj['photo']=str(path.with_name('餐照.jpg')) if obj.get('photo') else None
        yield obj

def record(ident,kcal,protein,low,high,reason,replace=False,root=INBOX):
    if not ID.fullmatch(ident) or not any((root/'待分析').glob('*/'+ident+'/餐次.json')):
        raise ValueError('未找到餐次')
    if not (0<=low<=kcal<=high<=15000 and 0<=protein<=1000) or not reason.strip():
        raise ValueError('请确认热量上下界、蛋白质和估算依据')
    out=root/'分析结果'/(ident+'.json')
    if out.exists() and not replace: raise ValueError('已有结果，修订请明确加 --replace')
    out.parent.mkdir(exist_ok=True)
    tmp=out.with_suffix('.tmp')
    tmp.write_text(json.dumps(dict(kcal=kcal,protein=protein,low=low,high=high,reason=reason[:600]),ensure_ascii=False,indent=2))
    tmp.replace(out)
    return out

def export_day(day, replace=False, root=INBOX):
    day = datetime.date.fromisoformat(day).isoformat()
    results = {}
    for note in sorted((root/'待分析'/day).glob('*/餐次.json')):
        ident = note.parent.name
        if not ID.fullmatch(ident):
            continue
        result = root/'分析结果'/(ident+'.json')
        if result.is_file():
            results[ident] = valid_estimate(json.loads(result.read_text()))
    if not results:
        raise ValueError('这一天还没有可导出的结果')
    packet = {'type': 'results-1', 'results': results}
    out = root/f'燕行结果-{day}.json'
    if out.exists() and not replace:
        if json.loads(out.read_text()) == packet:
            return out
        raise ValueError('这一天已导出过其他结果，更新文件请加 --replace')
    tmp = out.with_suffix('.tmp')
    tmp.write_text(json.dumps(packet, ensure_ascii=False, indent=2))
    tmp.replace(out)
    return out

if __name__=='__main__':
    os.umask(0o077)
    parser=argparse.ArgumentParser()
    parser.add_argument('id',nargs='?')
    parser.add_argument('--export-day', metavar='YYYY-MM-DD')
    for name in ('kcal','protein','low','high'):parser.add_argument('--'+name,type=float)
    parser.add_argument('--reason')
    parser.add_argument('--replace',action='store_true')
    args=parser.parse_args()
    if args.export_day:
        if args.id: parser.error('导出日期时无需餐次编号')
        try:
            print(export_day(args.export_day, args.replace))
        except ValueError as exc:
            parser.error(str(exc))
    elif args.id:
        if None in (args.kcal,args.protein,args.low,args.high,args.reason):
            parser.error('缺少 --kcal / --protein / --low / --high / --reason')
        print(record(args.id,args.kcal,args.protein,args.low,args.high,args.reason,args.replace))
    else:
        print(json.dumps(list(pending()),ensure_ascii=False,indent=2))
