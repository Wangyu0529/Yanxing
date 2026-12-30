"""Read only Yanxing's short-lived Activity.json from the user's paired iPhone, on demand."""
from pathlib import Path
from datetime import datetime, date, timedelta, timezone
from tempfile import TemporaryDirectory
import argparse
import json
import os
import subprocess
import sys

BUNDLE = os.environ.get('YANXING_BUNDLE_ID', 'com.example.yanxing.daily')
SOURCE = 'Library/Application Support/Yanxing/Activity.json'
FIELDS = {'steps','active','restHR','sleep','distance','minutes','strength','runHR','weight'}
CARDIO = {'vo2Max','hrv','hrvCount','walkHR','hrr1','sleepResp','sleepRespCount','sleepHRMin','sleepHRMax','sleepHRCount'}
MANUAL = FIELDS | {'split','rest','waist','narrow','pullKg','effort'}
SESSION = {'kind','start','minutes','km','meanHR','peakHR','elapsed','binSeconds'}

def run(*args):
    return subprocess.run(['/usr/bin/xcrun','devicectl',*args,'--timeout','20','-q'],
                          check=True, capture_output=True, timeout=30).stdout

def read_phone():
    records = json.loads(run('list','devices','--json-output','-'))['result']['devices']
    matches = []
    for device in records:
        conn = device.get('connectionProperties', {})
        hw = device.get('hardwareProperties', {})
        if (hw.get('marketingName') == 'iPhone 16 Pro' and conn.get('pairingState') == 'paired'
                and conn.get('transportType') in ('wired','localNetwork') and
                device.get('deviceProperties',{}).get('developerModeStatus') == 'enabled'):
            matches.append(hw['udid'])
    if len(matches) != 1:
        raise ValueError('未找到唯一可连接的已配对 iPhone 16 Pro。请解锁并打开燕行，若无线不可用，请接线。')
    with TemporaryDirectory(prefix='yanxing-summary-') as folder:
        target = Path(folder)/'Activity.json'
        run('device','copy','from','--device',matches[0],'--domain-type','appDataContainer',
            '--domain-identifier',BUNDLE,'--source',SOURCE,'--destination',str(target))
        if target.stat().st_size > 2_000_000:
            raise ValueError('运动摘要过大，已停止。')
        return json.loads(target.read_text())

def checked(packet):
    if packet.get('type') != 'yanxing-activity-1':
        raise ValueError('请使用燕行 1.3 或更新版本生成的本机健康摘要。')
    today = date.fromisoformat(packet['today'])
    captured = datetime.fromisoformat(packet['captured'].replace('Z','+00:00'))
    allowed = {(today-timedelta(days=i)).isoformat() for i in range(15)}
    days, manual, failed = packet['days'], packet['manual'], packet['failed']
    if set(days) | set(failed) != allowed or not set(manual)<=allowed or set(days)&set(failed):
        raise ValueError('摘要日期范围错误。')
    rows = {}
    for key in sorted(allowed):
        row = days.get(key, {})
        metrics, overrides = row.get('metrics',{}), manual.get(key,{})
        fields = {k:v for k,v in metrics.items() if k in (FIELDS | CARDIO) and type(v) in (float,int)}
        by_hand = {k:v for k,v in overrides.items() if k in MANUAL and type(v) in (float,int)}
        sessions = [{k:v for k,v in item.items() if k in SESSION and type(v) in (int,float,str)}
                    for item in row.get('sessions',[])]
        for obj,src in zip(sessions,row.get('sessions',[])):
            curve=src.get('curve')
            if not isinstance(curve,list) or not curve:continue
            step=obj.get('binSeconds')
            duration=obj.get('elapsed')
            if type(step)!=int or step<=0 or type(duration)!=int or duration<=0 or len(curve)>240:raise ValueError('心率曲线格式无效')
            prev=-1
            for point in curve:
                if (not isinstance(point,list) or len(point)!=2 or any(type(z)!=int for z in point)
                    or not prev<point[0]<duration or point[0]%step or not 0<point[1]<=1000):
                    raise ValueError('心率采样点无效')
                prev=point[0]
            obj['curve']=curve
        rows[key] = dict(metrics={**fields, **by_hand},manual=sorted(by_hand),sessions=sessions,
                         status='读取失败' if key in failed else '当日未结束' if key==packet['today'] else
                         '有数据' if fields or sessions else '缺数据')
    status = '摘要超过 24 小时，请打开燕行，点设置中的立即补读' if datetime.now(timezone.utc)-captured>timedelta(hours=24) else '请以读取时刻为准'
    return dict(captured=captured.astimezone().isoformat(),requestCardio=packet.get("requestCardio") is True,background=packet.get("background","unknown"),today=packet['today'],status=status,days=rows)

def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description='仅从配对手机读取本机健康摘要，临时文件用后移除')
    parser.add_argument('--json',action='store_true',help='输出数字和逐次训练，供本地分析')
    args = parser.parse_args()
    try:
        obj = checked(read_phone())
        if args.json:
            print(json.dumps(obj,ensure_ascii=False,allow_nan=False))
            return
        print('读取时间',obj['captured'],obj['status'])
        if obj['requestCardio']:print('请在手机「趋势 → 心肺与恢复」确认新增健康权限。')
        print('日期　体重 kg　睡眠 h　步数　静息心率　活动 kcal　运动')
        for key,r in obj['days'].items():
            m = r['metrics']
            values = [str(m.get(k,'—')) for k in ['weight','sleep','steps','restHR','active']]
            activity = ['%s %s %s分钟 %s km 均心率 %s' % tuple(s.get(k,'—') for k in ['start','kind','minutes','km','meanHR']) for s in r['sessions']]
            if m.get('split') in (1,2,3):
                activity.append('手填' + '推拉腿'[int(m['split'])-1])
            print(key,*values,' / '.join(activity) or '无训练记录',r['status'])
            pairs=[(label,m[k]) for k,label in [('vo2Max','VO₂max mL/kg/min'),('hrv','SDNN ms'),('hrr1','一分钟心率恢复'),('walkHR','步行心率'),('sleepResp','睡眠呼吸/分'),('sleepHRMin','睡眠最低心率'),('sleepHRMax','睡眠最高心率')] if k in m]
            if pairs:print('   ','　'.join(f'{label} {n}' for label,n in pairs))
    except (KeyError,TypeError,AttributeError,OSError,subprocess.SubprocessError,json.JSONDecodeError):
        sys.exit('摘要读取失败。请解锁已配对的 iPhone，打开燕行 → 设置 → 立即补读，稍后重试。')
    except ValueError as exc:
        sys.exit(str(exc))
if __name__=='__main__':
    main()
