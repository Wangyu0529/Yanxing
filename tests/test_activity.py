"""Exercise the paired-device summary using entirely artificial samples."""
import sys
import unittest
from datetime import date, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from tools.activity import checked


class Summary(unittest.TestCase):
    def setUp(self):
        start = date(2026, 1, 20)
        self.key = start.isoformat()
        self.days = {(start - timedelta(days=n)).isoformat(): {} for n in range(15)}
        self.session = dict(kind='跑步', start='11:30', minutes=80, meanHR=140)
        self.metrics = dict(steps=2011)
        self.days[self.key] = dict(metrics=self.metrics, sessions=[self.session])
        self.packet = dict(type='yanxing-activity-1', today=self.key, captured=self.key+'T12:30:00Z',
                           days=self.days, failed=[], manual={self.key: {'steps': 3000, 'note': 'ignore'}})

    def test_old_data(self):
        report = checked(self.packet)
        self.assertFalse(report['requestCardio'])
        self.assertEqual(report['days'][self.key]['metrics'], dict(steps=3000))
        self.assertEqual(report['days'][self.key]['sessions'], [self.session])

    def test_extra_fields(self):
        self.packet['requestCardio'] = True
        self.metrics.update(vo2Max=46, hrv=51.4, hrvCount=3, walkHR=83, hrr1=30,
                            sleepResp=14.5, sleepRespCount=12, sleepHRMin=43,
                            sleepHRMax=65, sleepHRCount=20, photo=52)
        self.session.update(elapsed=4800, binSeconds=30, curve=[[0,120],[90,145]], note='ignore')
        report = checked(self.packet)
        row = report['days'][self.key]
        self.assertTrue(report['requestCardio'])
        self.assertEqual(row['metrics'], {k:v for k,v in dict(self.metrics,steps=3000).items() if k!='photo'})
        self.assertEqual(row['sessions'][0]['curve'], self.session['curve'])
        self.assertNotIn('note', row['sessions'][0])

    def test_bad_curves(self):
        self.session.update(elapsed=8000, binSeconds=30)
        for seq in ([[0,100],[0,150]], [[30,130],[0,120]], [[8010,140]], [[4,156]], [[0,True]],
                    [[-30,99]], [[0,0]], [[30,'110']], [[30*i,120] for i in range(241)]):
            self.session['curve'] = seq
            with self.assertRaises(ValueError):
                checked(self.packet)
