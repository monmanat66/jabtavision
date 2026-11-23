import unittest
from counting_geometry import CrossingGate,validate_geometry,in_polygon,roi_line_coverage

class GateTests(unittest.TestCase):
    def config(self,**changes):
        return {'line_orientation':'segment','line_start':[10,50],'line_end':[90,50],'in_direction':'NEGATIVE_TO_POSITIVE','roi_polygon':[[10,20],[90,20],[90,90],[10,90]],**changes}
    def test_real_crossings_in_out_and_jitter(self):
        gate=CrossingGate(self.config())
        self.assertIsNone(gate.update(1,[50,40],0))
        self.assertIsNone(gate.update(1,[50,49.8],.5))
        self.assertIsNone(gate.update(1,[50,50.2],1))
        self.assertEqual(gate.update(1,[50,60],2)['direction'],'IN')
        self.assertIsNone(gate.update(1,[50,61],3))
        self.assertEqual(gate.update(1,[50,40],5)['direction'],'OUT')
    def test_outside_road_and_extended_line_do_not_count(self):
        gate=CrossingGate(self.config())
        gate.update(1,[95,40],0)
        self.assertEqual(gate.update(1,[95,60],1)['reason'],'outside_segment')
        gate=CrossingGate(self.config(roi_polygon=[[40,20],[80,20],[80,90],[40,90]]))
        gate.update(1,[20,40],0)
        self.assertEqual(gate.update(1,[20,60],1)['reason'],'outside_roi')
    def test_diagonal_real_exit_and_road_motion(self):
        gate=CrossingGate(self.config(line_start=[54,51],line_end=[99,68],roi_polygon=[[0,45],[54,51],[99,68],[99,99],[0,99]]))
        gate.update(1,[65,70],0)
        self.assertEqual(gate.update(1,[80,53],1)['direction'],'OUT')
        gate.update(2,[95,40],0)
        self.assertIsNone(gate.update(2,[55,30],1))
        gate.update(3,[80,53],0)
        self.assertEqual(gate.update(3,[65,70],1)['direction'],'IN')
    def test_gap_first_frame_and_reversed_orientation(self):
        gate=CrossingGate(self.config(in_direction='POSITIVE_TO_NEGATIVE'))
        gate.update(1,[50,40],0)
        self.assertIsNone(gate.update(1,[50,60],10))
        self.assertEqual(gate.update(1,[50,40],11)['direction'],'IN')
    def test_validation(self):
        for change in ({'line_end':[10,50]},{'line_start':[101,2]},{'in_direction':'LEFT_TO_RIGHT'},{'roi_polygon':[[10,10],[90,90],[10,90],[90,10]]},{'line_hysteresis_percent':float('nan')}):
            with self.assertRaises(ValueError):validate_geometry(self.config(**change))
        self.assertTrue(in_polygon([10,50],[[10,20],[90,20],[90,90],[10,90]]))

    def test_line_just_outside_roi_is_rejected_and_corrected_roi_counts(self):
        cfg=self.config(line_start=[48.2,41.4],line_end=[99.4,75.5],roi_polygon=[[0,1.7],[48,41.8],[99.6,75.6],[99,99],[0,99]])
        self.assertLess(roi_line_coverage(cfg['line_start'],cfg['line_end'],cfg['roi_polygon']),0.06)
        with self.assertRaisesRegex(ValueError,'ROI'):
            validate_geometry({**cfg,'roi_polygon':[[0,80],[100,80],[100,99],[0,99]]})
        cfg['roi_polygon']=[[0,1.7],[48,39.4],[100,73.5],[100,99],[0,99]]
        self.assertAlmostEqual(roi_line_coverage(cfg['line_start'],cfg['line_end'],cfg['roi_polygon']),1)
        gate=CrossingGate(cfg)
        gate.update(42,[66,60],0)
        self.assertEqual(gate.update(42,[66,49],1)['direction'],'OUT')

if __name__=='__main__':unittest.main()
