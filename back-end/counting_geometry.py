"""Finite oriented counting gates in normalized image percentages; no ML dependencies."""
import math

EPS = 1e-8
SEGMENT_DIRECTIONS = ('NEGATIVE_TO_POSITIVE', 'POSITIVE_TO_NEGATIVE')


def point(value):
    if not isinstance(value, (list, tuple)) or len(value) != 2:
        raise ValueError('point must contain x and y percentages')
    if any(isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v) or not 0 <= v <= 100 for v in value):
        raise ValueError('point coordinates must be between 0 and 100')
    return tuple(float(v) for v in value)


def cross(a, b):
    return a[0]*b[1]-a[1]*b[0]


def subtract(a, b):
    return (a[0]-b[0], a[1]-b[1])


def segment_intersection(a, b, c, d):
    r, s = subtract(b,a), subtract(d,c)
    denominator = cross(r,s)
    if abs(denominator) < EPS:
        return None
    t, u = cross(subtract(c,a),s)/denominator, cross(subtract(c,a),r)/denominator
    if -EPS <= t <= 1+EPS and -EPS <= u <= 1+EPS:
        return (a[0]+t*r[0], a[1]+t*r[1])
    return None


def in_polygon(p, polygon):
    if not polygon:
        return True
    inside = False
    for i,a in enumerate(polygon):
        b = polygon[(i+1) % len(polygon)]
        if abs(cross(subtract(p,a),subtract(b,a))) < EPS and min(a[0],b[0])-EPS<=p[0]<=max(a[0],b[0])+EPS and min(a[1],b[1])-EPS<=p[1]<=max(a[1],b[1])+EPS:
            return True
        if (a[1]>p[1]) != (b[1]>p[1]):
            if p[0] < (b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0]:
                inside = not inside
    return inside


def roi_line_coverage(a, b, polygon):
    """Fraction of finite gate inside ROI, including polygon boundaries."""
    if not polygon:
        return 1.0
    delta = subtract(b, a)
    length2 = sum(v*v for v in delta)
    if length2 < EPS:
        return 0.0
    cuts = [0.0, 1.0]
    for i, p in enumerate(polygon):
        hit = segment_intersection(a, b, p, polygon[(i+1) % len(polygon)])
        if hit is not None:
            cuts.append(max(0, min(1, sum((hit[j]-a[j])*delta[j] for j in (0,1))/length2)))
    cuts = sorted(set(cuts))
    return sum(hi-lo for lo,hi in zip(cuts,cuts[1:]) if in_polygon((a[0]+delta[0]*(lo+hi)/2,a[1]+delta[1]*(lo+hi)/2),polygon))


def validate_geometry(config):
    orientation = config.get('line_orientation','vertical')
    if orientation not in ('vertical','horizontal','segment'):
        raise ValueError('invalid line_orientation')
    if orientation != 'segment':
        return config
    a,b = point(config.get('line_start')),point(config.get('line_end'))
    if math.dist(a,b) < 2:
        raise ValueError('line endpoints must be at least 2 percent apart')
    if config.get('in_direction') not in SEGMENT_DIRECTIONS:
        raise ValueError('segment requires an oriented IN side')
    polygon = config.get('roi_polygon',[])
    if not isinstance(polygon,list) or (polygon and not 3 <= len(polygon) <= 16):
        raise ValueError('ROI must contain 3 to 16 vertices, or be empty')
    polygon = [point(p) for p in polygon]
    if polygon:
        if len(set(polygon)) != len(polygon):
            raise ValueError('ROI vertices must be distinct')
        area = abs(sum(cross(p,polygon[(i+1)%len(polygon)]) for i,p in enumerate(polygon)))/2
        if area < 1:
            raise ValueError('ROI area is too small')
        for i,p in enumerate(polygon):
            for j,q in enumerate(polygon):
                if i >= j or (i+1)%len(polygon)==j or (j+1)%len(polygon)==i:
                    continue
                if segment_intersection(p,polygon[(i+1)%len(polygon)],q,polygon[(j+1)%len(polygon)]) is not None:
                    raise ValueError('ROI must not intersect itself')
        if roi_line_coverage(a,b,polygon) < EPS:
            raise ValueError('เส้นนับอยู่นอก ROI ทั้งเส้น กรุณาขยายกรอบ ROI ให้ครอบเส้นนับ')
    for key,default,low,high in [('line_hysteresis_percent',.7,.1,5),('crossing_cooldown_seconds',2,0,30),('track_max_gap_seconds',5,.1,30)]:
        v=config.get(key,default)
        if isinstance(v,bool) or not isinstance(v,(int,float)) or not math.isfinite(v) or not low<=v<=high:
            raise ValueError('invalid '+key)
    return config


class CrossingGate:
    def __init__(self,config):
        validate_geometry(config)
        self.a,self.b = point(config['line_start']),point(config['line_end'])
        self.roi = [point(p) for p in config.get('roi_polygon',[])]
        self.in_direction = config['in_direction']
        self.band = float(config.get('line_hysteresis_percent',.7))
        self.cooldown = float(config.get('crossing_cooldown_seconds',2))
        self.max_gap = float(config.get('track_max_gap_seconds',5))
        self.tracks = {}

    def clear(self):
        self.tracks.clear()

    def prune(self,now):
        self.tracks = {k:v for k,v in self.tracks.items() if now-v['seen'] <= 60}

    def update(self,track_id,p,now):
        p = point(p)
        distance = cross(subtract(self.b,self.a),subtract(p,self.a))/math.dist(self.a,self.b)
        side = 1 if distance > self.band else -1 if distance < -self.band else 0
        previous = self.tracks.get(track_id)
        if previous and now-previous['seen'] > self.max_gap:
            previous = None
        if not previous:
            self.tracks[track_id] = {'seen':now,'point':p if side else None,'side':side,'last_count':-math.inf}
            return None
        previous['seen'] = now
        if not side:
            return None  # Preserve the last stable side while inside the hysteresis band.
        old_point,old_side = previous['point'],previous['side']
        previous.update(point=p,side=side)
        if not old_point or not old_side or old_side == side:
            return None
        crossing = segment_intersection(old_point,p,self.a,self.b)
        if crossing is None:
            return {'direction':None,'reason':'outside_segment','point':p}
        if not in_polygon(crossing,self.roi):
            return {'direction':None,'reason':'outside_roi','point':crossing}
        if now-previous['last_count'] < self.cooldown:
            return {'direction':None,'reason':'cooldown','point':crossing}
        forward = old_side < side
        direction = 'IN' if forward == (self.in_direction=='NEGATIVE_TO_POSITIVE') else 'OUT'
        previous['last_count'] = now
        return {'direction':direction,'reason':'accepted','point':crossing}
