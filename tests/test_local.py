import tempfile,sys,unittest,json,plistlib
from pathlib import Path
from unittest.mock import patch
from xml.etree import ElementTree
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
import server
from tools import meals

class LocalTests(unittest.TestCase):
    def test_inbox(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(server,'INBOX',Path(folder)):
            root=Path(folder)
            ident="ab"*16
            obj=dict(date="2026-12-16",id=ident,slot="午餐",desc="测试数据")
            server.receive(obj)
            server.receive(obj)
            self.assertEqual(len(list(meals.pending(root))),1)
            with self.assertRaises(ValueError):
                server.receive(dict(obj,id="../bad"))
            with self.assertRaises(ValueError):
                meals.record(ident,650,33,700,900,"test",root=root)
            meals.record(ident,650,33,450,900,"test",root=root)
            self.assertEqual(server.results([ident])[ident]['protein'],33)
            out=meals.export_day("2026-12-16",root=root)
            self.assertEqual(json.loads(out.read_text()),{'type':'results-1','results':server.results([ident])})
            self.assertEqual(meals.export_day("2026-12-16",root=root),out)
            with self.assertRaises(ValueError):
                meals.export_day("2026-12-15",root=root)
            self.assertFalse(list(meals.pending(root)))
            with self.assertRaises(ValueError):
                meals.record(ident,620,31,500,820,"test",root=root)
            with self.assertRaises(ValueError):
                server.results(['../../bad'])

    def test_history(self):
        history=json.loads((ROOT/'demo/history.json').read_text())['days']
        self.assertEqual(len(history),69)
        self.assertNotIn('weight',history['2026-09-06'])
        self.assertEqual(history['2026-12-16']['narrow'],84)
        self.assertEqual(history['2026-09-10']['nutrition']['kcal'],2500)

    def test_ios_structure(self):
        ios=ROOT/'ios'
        proj=ios/'Yanxing.xcodeproj'
        pbx=(proj/'project.pbxproj').read_text()
        for f in ['YanxingApp.swift','HealthReader.swift','LocalServices.swift','Info.plist','Yanxing.entitlements','PrivacyInfo.xcprivacy']:
            self.assertIn(f,pbx)
            self.assertTrue((ios/'Yanxing'/f).is_file())
        scheme=ElementTree.parse(proj/'xcshareddata/xcschemes/Yanxing.xcscheme')
        self.assertIn(scheme.find('.//BuildableReference').attrib['BlueprintIdentifier'],pbx)
        info=plistlib.loads((ios/'Yanxing/Info.plist').read_bytes())
        for key in ['NSCameraUsageDescription','NSHealthShareUsageDescription','NSLocalNetworkUsageDescription']:
            self.assertTrue(info[key])
        self.assertTrue(plistlib.loads((ios/'Yanxing/Yanxing.entitlements').read_bytes())['com.apple.developer.healthkit'])
        self.assertEqual(server.FILES,{p.name for p in server.WEB.iterdir() if p.is_file() and not p.name.startswith('.')})

if __name__=='__main__':unittest.main()
