"""Grim Oak level authoring. Builds maps with drawing helpers (no hand-counted ASCII), validates them,
and emits web/levels.js. Original story, characters and layouts inspired by the light-puzzle survival
horror format of the J2ME classic."""
import json, sys

TILES = {
    # ch: (name, solid, opaque)
    '#': ('stone_wall', 1, 1), 'b': ('brick_wall', 1, 1), 'w': ('wood_wall', 1, 1), 'T': ('tree', 1, 1),
    'h': ('hedge', 1, 1), 'O': ('oak', 1, 1), 's': ('shelf', 1, 1), 'P': ('pillar', 1, 1),
    'f': ('fence', 1, 0), '~': ('water', 1, 0), 't': ('table', 1, 0), 'k': ('barrel', 1, 0), 'p': ('pew', 1, 0),
    'a': ('altar', 1, 0), 'e': ('bed', 1, 0), 'g': ('grave', 1, 0), 'c': ('coffin', 1, 0), 'u': ('well', 1, 0),
    'm': ('millstone', 1, 0), 'r': ('rocks', 1, 0), 'q': ('counter', 1, 0),
    ',': ('grass', 0, 0), 'd': ('dirt', 0, 0), ':': ('cobble', 0, 0), '=': ('wood', 0, 0), '-': ('flag', 0, 0),
    '_': ('carpet', 0, 0), 'n': ('bridge', 0, 0),
    'W': ('window', 1, 1), 'F': ('fireplace', 1, 1), 'X': ('boarded', 1, 1), 'D': ('door', 0, 0), 'G': ('gate', 0, 0),
    '>': ('stairs_down', 0, 0), '<': ('stairs_up', 0, 0),
    'l': ('lino', 0, 0), 'H': ('hosp_wall', 1, 1), 'z': ('cabinet', 1, 1), 'y': ('desk', 1, 0), 'v': ('wheelchair', 1, 0),
    'j': ('gurney', 1, 0),
}
WALLS = set('#bwThOsPWFX')


class M:
    def __init__(self, mid, name, w, h, fill, outdoor=False, wall='#'):
        self.id, self.name, self.w, self.h, self.outdoor = mid, name, w, h, outdoor
        self.g = [[fill] * w for _ in range(h)]
        self.ents = []
        self.wall = wall
        self.rect(0, 0, w - 1, h - 1, wall)

    def set(self, x, y, ch): self.g[y][x] = ch

    def get(self, x, y): return self.g[y][x]

    def fill(self, x0, y0, x1, y1, ch):
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1): self.g[y][x] = ch

    def rect(self, x0, y0, x1, y1, ch):
        for x in range(x0, x1 + 1): self.g[y0][x] = ch; self.g[y1][x] = ch
        for y in range(y0, y1 + 1): self.g[y][x0] = ch; self.g[y][x1] = ch

    def hline(self, x0, x1, y, ch):
        for x in range(x0, x1 + 1): self.g[y][x] = ch

    def vline(self, x, y0, y1, ch):
        for y in range(y0, y1 + 1): self.g[y][x] = ch

    def ent(self, t, x, y, **kw):
        e = dict(t=t, x=x, y=y, **kw)
        self.ents.append(e)
        return e

    def door(self, x, y, ch='D', **kw):
        self.set(x, y, ch)
        return self.ent('door', x, y, gate=(ch == 'G'), **kw)

    def dump(self):
        print(f"== {self.id} ({self.w}x{self.h})")
        print("    " + "".join(str(x % 10) for x in range(self.w)))
        occ = {(e['x'], e['y']): e for e in self.ents}
        sym = dict(lantern='L', flashlight='f', mirror='M', box='B', key='K', item='i', survivor='S', npc='N', monster='@',
                   plate='o', sensor='E', lever='/', lamp='*', brazier='*', candle='*', note='?', arcade='A', dartboard='A',
                   fusebox='Z', door=None, exit='x', greatlantern='G', start='&', switch='$', ceiling='^')
        for y in range(self.h):
            row = ""
            for x in range(self.w):
                e = occ.get((x, y))
                s = sym.get(e['t']) if e else None
                row += s if s else self.g[y][x]
            print(f"{y:3d} {row}")

    def validate(self):
        assert all(len(r) == self.w for r in self.g), self.id
        for e in self.ents:
            x, y = e['x'], e['y']
            assert 0 <= x < self.w and 0 <= y < self.h, (self.id, e)
            ch = self.g[y][x]
            if e['t'] == 'door': assert ch in 'DG', (self.id, e, ch)
            elif e['t'] in ('exit',): pass
            elif e['t'] in ('switch', 'ceiling'): pass
            elif e['t'] in ('sensor', 'lamp', 'fusebox', 'arcade', 'dartboard', 'greatlantern', 'brazier', 'npc', 'survivor',
                            'lantern', 'flashlight', 'mirror', 'box', 'key', 'item', 'note', 'plate', 'lever', 'monster', 'candle', 'secret'):
                assert TILES[ch][1] == 0 or ch in 'DG', (self.id, e, ch)

    def js(self):
        return dict(id=self.id, name=self.name, w=self.w, h=self.h, outdoor=self.outdoor,
                    rows=["".join(r) for r in self.g], ents=self.ents)


maps = {}


# =============================================================== ACT I — GRIM OAK'S HOSPITAL (Darkest Fear)
m = M('reception', "Grim Oak's Hospital — Reception", 24, 16, 'l', wall='H')
m.hline(1, 7, 4, 'H'); m.vline(7, 1, 4, 'H'); m.door(4, 4)                 # records office
m.set(0, 2, 'W')
m.hline(8, 22, 4, 'H'); m.set(12, 4, 'l')                                   # corridor wall with an opening
m.door(23, 2, lock='ward_key', to='ward', tx=1, ty=8, dir='right')
m.hline(8, 15, 7, 'y')                                                      # reception desk
m.set(2, 6, 'v'); m.set(20, 6, 'j'); m.set(21, 9, 'z'); m.set(1, 9, 'z'); m.set(2, 1, 'z')
m.ent('start', 11, 13, dir='up', held='flashlight')
m.ent('box', 16, 6)
m.ent('switch', 11, 5, id='sw_lobby')
for (x, y) in [(5, 10), (18, 10), (11, 12), (16, 2)]: m.ent('ceiling', x, y, need=['sw_lobby'])
m.ent('key', 3, 2, id='ward_key', name='Ward Key')
m.ent('survivor', 21, 13, name='Edgar', gift=None, look='patient',
      thanks="You're Dr. Warden's husband? She went up to the east ward with the little girl when the power died. "
             "Mind the dark — it bites.")
m.ent('monster', 4, 11); m.ent('monster', 19, 12); m.ent('monster', 5, 2)
m.ent('note', 9, 9, title="Pager slip, reception desk",
      text="DR. S. WARDEN — EAST WARD — URGENT. Patients report 'shapes' in unlit rooms. Generator failing. "
           "Do NOT let the children wander the basement.")
maps[m.id] = m

m = M('ward', "Grim Oak's Hospital — East Ward", 26, 16, 'l', wall='H')
m.door(0, 8, to='reception', tx=22, ty=2, dir='left')
for x in (6, 13, 20): m.set(x, 0, 'W')
for y in (3, 6):
    for x in (3, 6, 9, 16, 19): m.set(x, y, 'e')
m.vline(21, 8, 15, 'H'); m.hline(21, 24, 8, 'H')
m.door(21, 13, ch='G', need=['eye_ward'], latch=True)
m.set(23, 12, '>')
m.ent('exit', 23, 12, to='basement', tx=3, ty=2, dir='right')
m.ent('sensor', 20, 11, id='eye_ward')
m.ent('mirror', 3, 13, o='/')
m.ent('ceiling', 6, 9, on=True); m.ent('ceiling', 16, 4, on=True)
m.set(10, 13, 'z'); m.set(16, 13, 'j'); m.set(1, 14, 'v')
m.ent('survivor', 2, 2, name='Martin', gift=None, look='patient',
      thanks="I counted the beds so I wouldn't hear them breathing. A woman doctor and a girl went through the gate to the stairs.")
m.ent('survivor', 24, 3, name='Nurse Agatha', gift='h_fuse', gift_name='Generator Fuse', look='nurse',
      thanks="Bless you. Your wife locked the stair-gate behind her — it only opens for the light-eye. "
             "Take this fuse; the basement generator blew and everything down there went black.")
m.ent('monster', 8, 9); m.ent('monster', 17, 14); m.ent('monster', 23, 6); m.ent('monster', 5, 12)
m.ent('note', 12, 14, title="Ward chart", text="Night staff: the north windows let in the moon. "
      "The old surgeon's trick — a looking-glass angled right — will carry it anywhere you need.")
maps[m.id] = m

m = M('basement', "Grim Oak's Hospital — Basement", 26, 18, '-', wall='#')
m.set(2, 2, '<')
m.ent('exit', 2, 2, to='ward', tx=22, ty=12, dir='left')
m.vline(9, 1, 8, '#'); m.set(9, 5, '-')                                     # boiler room
m.ent('fusebox', 6, 1, id='gen', fixed=False, need_item='h_fuse')
m.hline(16, 25, 7, '#'); m.vline(16, 1, 7, '#'); m.door(16, 4, need=['gen'], latch=True)   # morgue (electric lock)
m.hline(16, 25, 10, '#'); m.vline(16, 10, 16, '#'); m.door(16, 13, ch='G', need=['bp1', 'bp2'])  # operating theatre
m.ent('plate', 10, 15, id='bp1'); m.ent('plate', 12, 15, id='bp2')
m.ent('box', 9, 13); m.ent('box', 13, 13)
for (x, y) in [(19, 2), (22, 2), (19, 5), (22, 5)]: m.set(x, y, 'j')
m.set(20, 13, 'j')
m.set(1, 7, 'k'); m.set(3, 7, 'k'); m.set(12, 1, 'z'); m.set(13, 1, 'z')
for (x, y) in [(5, 9), (12, 5), (20, 8), (5, 14), (13, 9)]: m.ent('ceiling', x, y, need=['gen'])
m.ent('survivor', 24, 3, name='Susan', gift=None, look='susan',
      thanks="Thomas! You came — you actually came. Helen ran when the lights failed, toward the operating theatre. "
             "Its gate is weighted; the old porters used crates on the plates.")
m.ent('survivor', 22, 15, name='Helen', gift=None, look='helen_child', act_end=True,
      thanks="Daddy! The shadows were talking to me. They said I'm one of them now. I told them no.")
m.ent('monster', 4, 12); m.ent('monster', 11, 3); m.ent('monster', 20, 3); m.ent('monster', 14, 16); m.ent('monster', 23, 12)
maps[m.id] = m

# =============================================================== ACT II — 1. THE OLD ROAD
m = M('road', 'The Old Road', 30, 15, ',', outdoor=True, wall='T')
m.hline(0, 29, 5, 'd')
m.set(0, 5, 'T')
for (x, y) in [(5, 1), (6, 1), (15, 1), (16, 1), (17, 1), (25, 1), (26, 1), (10, 2), (3, 3), (22, 3), (3, 8), (23, 8), (25, 13), (18, 12), (19, 12)]:
    m.set(x, y, 'T')
m.vline(27, 1, 4, 'f'); m.vline(27, 6, 13, 'f')
m.vline(28, 1, 4, 'h'); m.vline(28, 6, 13, 'h')
m.set(29, 5, 'd')
# shed
m.rect(9, 8, 14, 12, 'b'); m.fill(10, 9, 13, 11, '=')
m.set(14, 10, 'W')
m.door(11, 12)
m.ent('actstart', 2, 5, dir='right')
m.ent('lantern', 3, 6, lit=True)
m.ent('box', 12, 10)
m.ent('key', 10, 9, id='gate_key', name='Gate Key')
m.door(28, 5, ch='G', lock='gate_key')
m.ent('exit', 29, 5, to='square', tx=16, ty=22, dir='up')
for x in (8, 16, 24): m.ent('lamp', x, 4, on=False, broken=True)
m.ent('monster', 19, 10); m.ent('monster', 6, 12); m.ent('monster', 21, 2)
m.ent('note', 12, 2, title="A letter, rain-soaked",
      text="Father — I'm sorry. I had to come back. The voices from that night call me 'sister' now, and the monks "
           "say only their Abbot can quiet them. They have put out every lamp in Grim Oak. If you follow me, bring light. "
           "I'll be in the clock tower, by the Great Lantern. — Helen")
maps[m.id] = m

# =============================================================== 2. GRIM OAK SQUARE (hub)
m = M('square', 'Grim Oak Square', 34, 24, ':', outdoor=True, wall='b')
# building facades
m.fill(1, 1, 7, 3, 'b'); m.fill(26, 1, 32, 3, 'b'); m.fill(11, 1, 22, 2, '#')
m.door(17, 2)                                   # chapel
m.set(17, 1, '#')
m.door(29, 3, lock='tower_key')                 # clock tower
m.door(0, 8)                                    # inn (west wall)
m.door(33, 12, ch='G', lock='mill_key')         # mill gate (east wall)
m.set(16, 23, ':'); m.set(17, 23, ':')          # south road
m.fill(16, 10, 17, 11, 'O')                     # the great dead oak
m.set(6, 5, 'u')                                # well
for (x, y) in [(2, 12), (2, 13), (2, 14), (31, 16), (31, 17), (31, 18), (8, 20), (9, 20), (24, 20), (25, 20)]:
    m.set(x, y, 'h')
for (x, y) in [(12, 6), (21, 6), (12, 15), (21, 15)]: m.set(x, y, 'k')
m.fill(1, 19, 4, 22, ','); m.fill(29, 19, 32, 22, ','); m.set(3, 21, 'T'); m.set(30, 21, 'T')
for x in (14, 19): m.set(x, 23, 'b')
m.ent('exit', 16, 23, to='road', tx=27, ty=5, dir='left')
m.ent('exit', 17, 23, to='road', tx=27, ty=5, dir='left')
m.doors_to = None
m.ents[[i for i, e in enumerate(m.ents) if e['x'] == 17 and e['y'] == 2][0]].update(to='chapel', tx=13, ty=16, dir='up')
m.ents[[i for i, e in enumerate(m.ents) if e['x'] == 29 and e['y'] == 3][0]].update(to='tower', tx=11, ty=20, dir='up')
m.ents[[i for i, e in enumerate(m.ents) if e['x'] == 0 and e['y'] == 8][0]].update(to='inn', tx=26, ty=8, dir='left')
m.ents[[i for i, e in enumerate(m.ents) if e['x'] == 33 and e['y'] == 12][0]].update(to='mill', tx=1, ty=10, dir='right')
m.ent('brazier', 15, 21)
m.ent('brazier', 18, 21)
for (x, y) in [(4, 5), (10, 7), (23, 7), (10, 16), (23, 16), (28, 5)]:
    m.ent('lamp', x, y, on=False, need=['square_fuse'])
m.ent('fusebox', 5, 4, id='square_fuse', fixed=False)
m.ent('survivor', 2, 4, name='Old Maeve', gift=None,
      thanks="Light... oh, mercy — you're Warden, the one who carried his girl out of the hospital. The monks snuffed the lamps at vespers and the dark came "
             "up out of the cobbles. Bram at the inn still has a fire laid — if anyone has a match.")
m.ent('monster', 8, 12); m.ent('monster', 25, 10); m.ent('monster', 20, 4); m.ent('monster', 27, 18); m.ent('monster', 5, 16)
m.ent('note', 31, 9, title="Notice, nailed to the oak's fence",
      text="BY ORDER OF THE ABBOT OF THE ASHEN BELL: All lamps, candles and hearths are to remain unlit until "
           "the Bell is rung. Darkness is the cure. Those who kindle light invite the Hollow upon themselves.")
maps[m.id] = m

# =============================================================== 3. THE CROOKED INN
m = M('inn', 'The Crooked Inn', 28, 18, '=', wall='w')
m.vline(18, 1, 9, 'w'); m.set(18, 5, '=')           # hall | kitchen opening
m.hline(1, 26, 10, 'w'); m.set(6, 10, '='); m.set(20, 10, '=')
m.vline(14, 11, 16, 'w')                               # storeroom | back room
m.set(9, 0, 'F')
m.door(27, 8, to='square', tx=1, ty=8, dir='right')
m.set(27, 3, 'W')
for (x, y) in [(4, 4), (5, 4), (12, 4), (13, 4), (4, 7), (5, 7), (12, 7), (13, 7)]: m.set(x, y, 't')
m.hline(15, 17, 2, 'q')
m.hline(21, 25, 1, 'q'); m.set(26, 5, 'k'); m.set(26, 6, 'k')
# storeroom: fuse sealed behind shelves, a box blocks the gap
m.hline(1, 13, 13, 's'); m.set(4, 13, '=')
m.fill(1, 14, 3, 14, 's'); m.set(3, 15, 's')
m.ent('box', 4, 13)
m.ent('box', 7, 12)
m.ent('item', 1, 16, id='fuse', name='Ceramic Fuse')
m.ent('survivor', 12, 16, name='Little Pip', gift=None,
      thanks="I hid when the Hollow came in the kitchen door. Bram said stay in the dark so they don't see you. That's wrong, isn't it?")
# back room (secret: shelf-box blocks the doorway)
m.ent('box', 20, 11, secret=True)
m.ent('candle', 25, 15)
m.ent('arcade', 25, 12, game='worm', name='WORM — a coin-op left by a travelling showman')
m.ent('dartboard', 16, 11, name='Dartboard')
m.ent('item', 23, 16, id='oil', name='Lamp Oil')
# kitchen
m.ent('item', 25, 2, id='matches', name='Box of Matches')
m.ent('monster', 22, 6); m.ent('monster', 9, 15)
m.ent('survivor', 9, 3, name='Bram the Innkeeper', gift='chapel_key', gift_name='Chapel Key', need_fire=True,
      thanks="Warmth. Gods, warmth. Take this — the chapel key. The Abbot locked it from outside when Sister Ilse "
             "refused to snuff the altar candles. And a fuse blew in my storeroom; the square's lamps run off that box by the well.")
m.ent('note', 2, 8, title="Bram's tally slate",
      text="Ale 3. Bread 2. Pip — owes me a smile. Monks paid in silver, bought every candle in town. Why?")
maps[m.id] = m

# =============================================================== 4. CHAPEL OF THE ASHEN BELL
m = M('chapel', 'Chapel of the Ashen Bell', 26, 18, '-', wall='#')
m.vline(5, 1, 6, '#'); m.hline(1, 5, 6, '#')          # west chamber (crypt stairs)
m.door(5, 3, need=['eye_chapel'], latch=True)
m.set(2, 2, '>')
m.ent('exit', 2, 2, to='crypt', tx=3, ty=1, dir='down')
m.door(13, 17, to='square', tx=17, ty=3, dir='down')
m.set(25, 9, 'W')
m.set(9, 9, 'P'); m.set(9, 4, 'P'); m.set(18, 4, 'P'); m.set(18, 13, 'P'); m.set(9, 13, 'P')
m.hline(11, 13, 2, 'a')
for y in (11, 12, 14, 15):
    m.hline(7, 11, y, 'p'); m.hline(15, 19, y, 'p')
# vestry (SE)
m.hline(21, 24, 11, '#'); m.vline(21, 11, 16, '#'); m.set(21, 14, '-')
m.ent('box', 21, 14, secret=True)
m.ent('item', 23, 15, id='oil', name='Lamp Oil')
m.ent('arcade', 24, 12, game='pong', name='BELL-TENNIS — the novices\' forbidden amusement')
m.ent('sensor', 6, 5, id='eye_chapel')
m.ent('mirror', 20, 7, o='/')
m.ent('mirror', 3, 15, o='/')
m.ent('candle', 11, 3); m.ent('candle', 13, 3)
m.ent('npc', 12, 4, name='Brother Aldous', role='monk',
      lines=["You should not have come back, Warden. The Abbot says the dark is a fast before the Bell.",
             "...But the moon still enters by the east window. Light that is turned aside is still light.",
             "The crypt opens for the Eye beside the west chamber. The Eye opens only for light."])
m.ent('survivor', 22, 3, name='Sister Ilse', gift=None,
      thanks="Bless you. The Abbot means to ring the Ashen Bell at the turn of the night — he believes it will "
             "call the Hollow into him and make him their shepherd. Gravedigger Cole went into the crypt after the iron key.")
m.ent('monster', 3, 10); m.ent('monster', 23, 7); m.ent('monster', 16, 16)
m.ent('note', 7, 16, title="Hymnal, margin note", text="When moonlight strikes the silvered glass, it bends as water bends a stick.")
maps[m.id] = m

# =============================================================== 5. THE CRYPT
m = M('crypt', 'The Crypt', 24, 16, '-', wall='#')
m.set(2, 1, '<')
m.ent('exit', 2, 1, to='chapel', tx=3, ty=2, dir='right')
m.vline(12, 1, 14, '#')
m.door(12, 8, ch='G', need=['plate_a', 'plate_b'])
m.ent('plate', 5, 12, id='plate_a'); m.ent('plate', 8, 12, id='plate_b')
m.ent('box', 6, 9)
for (x, y) in [(3, 5), (5, 5), (7, 5), (9, 5), (3, 14), (16, 3), (19, 3), (16, 12)]: m.set(x, y, 'c')
for (x, y) in [(14, 6), (17, 6), (20, 6), (14, 10), (20, 10)]: m.set(x, y, 'g')
m.vline(18, 8, 11, '#')
m.ent('candle', 4, 2)
m.ent('flashlight', 10, 10, dir='down')
m.ent('key', 21, 3, id='mill_key', name='Iron Mill Key')
m.ent('survivor', 21, 13, name='Gravedigger Cole', gift='crowbar', gift_name='Crowbar',
      thanks="Thought I'd be bones down here with the rest. Take my bar — it'll lever a board off any window. The mill "
             "sluice gate runs on old Hale's lever; it won't stay up long.")
m.ent('monster', 15, 2); m.ent('monster', 15, 13); m.ent('monster', 21, 9); m.ent('monster', 9, 2)
m.ent('note', 10, 14, title="Epitaph",
      text="Here lies Agnes Thorne, lamplighter. She never let a street go dark. — Five years ago the hospital went dark the same way.")
maps[m.id] = m

# =============================================================== 6. THE MILL
m = M('mill', 'Hale\'s Mill', 32, 20, ',', outdoor=True, wall='T')
m.fill(12, 1, 13, 18, '~'); m.set(12, 10, 'n'); m.set(13, 10, 'n')
m.set(0, 10, ',')
m.ent('exit', 0, 10, to='square', tx=32, ty=12, dir='left')
m.rect(19, 3, 29, 16, 'w'); m.fill(20, 4, 28, 15, '=')
m.door(19, 10, ch='G', need=['sluice'])
m.ent('lever', 3, 17, id='sluice', timer=7.0)
m.ent('lever', 20, 11, id='sluice', timer=7.0)
m.set(26, 6, 'm'); m.set(27, 6, 'm'); m.set(26, 7, 'm'); m.set(27, 7, 'm')
m.set(28, 9, 'X')
m.hline(20, 24, 12, 'w'); m.vline(24, 12, 15, 'w'); m.door(22, 12, ch='G', need=['mill_plate'])
m.ent('plate', 21, 8, id='mill_plate')
m.ent('box', 24, 9)
m.ent('key', 21, 14, id='tower_key', name='Clock Tower Key')
m.ent('survivor', 27, 14, name='Miller Hale', gift=None, thanks="The wheel's stopped but I'm not. The tower key — "
      "Your Helen left it with me. She's up there with the Abbot and the Great Lantern. Go!")
for (x, y) in [(4, 4), (8, 14), (16, 6), (16, 15), (7, 3)]: m.set(x, y, 'T')
for (x, y) in [(9, 9), (10, 12), (15, 8)]: m.set(x, y, 'r')
m.ent('lamp', 11, 9, on=True)
m.ent('monster', 6, 6); m.ent('monster', 7, 15); m.ent('monster', 16, 3); m.ent('monster', 17, 12); m.ent('monster', 25, 5)
m.ent('item', 2, 2, id='oil', name='Lamp Oil')
m.ent('note', 30, 18, title="Hale's ledger", text="Lever on the low meadow lifts the sluice-gate. Seven breaths, no more. Pray the moon's out.")
maps[m.id] = m

# =============================================================== 7. THE CLOCK TOWER (finale)
m = M('tower', 'The Clock Tower', 22, 22, '-', wall='#')
m.door(11, 21, to='square', tx=29, ty=4, dir='down')
m.set(21, 15, 'W')
m.hline(1, 20, 6, '#')
m.door(10, 6, ch='G', need=['eye_w', 'eye_e', 'eye_s']); m.ents[-1]['latch'] = True
m.ent('greatlantern', 10, 3)
m.ent('brazier', 9, 20); m.ent('brazier', 13, 20)
m.ent('candle', 9, 7); m.ent('candle', 12, 7); m.ent('candle', 8, 2)
m.ent('sensor', 2, 9, id='eye_w'); m.ent('sensor', 19, 9, id='eye_e'); m.ent('sensor', 11, 13, id='eye_s')
m.set(4, 9, 'P'); m.set(17, 9, 'P'); m.set(8, 17, 'P'); m.set(14, 17, 'P')
m.ent('mirror', 6, 18, o='\\')
m.ent('flashlight', 16, 19, dir='up')
m.ent('lantern', 3, 19, lit=False)
m.ent('item', 18, 2, id='oil', name='Lamp Oil')
m.ent('npc', 13, 2, name='Abbot Mortlake', role='abbot',
      lines=["Doctor Warden. Five years I waited for you to bring her back to us.",
             "Every light you kindle wounds them. When the Bell rings, they will come to me as sheep to a shepherd.",
             "Three Eyes guard the stair. Light them all at once, if you can. You cannot."])
m.ent('survivor', 6, 2, name='Helen', gift=None, final=True, look='helen',
      thanks="Father... the voices are gone. The light burned them out of me. Let's go home — and never look back.")
m.ent('monster', 4, 14); m.ent('monster', 18, 12); m.ent('monster', 6, 11); m.ent('monster', 16, 3); m.ent('monster', 3, 3)
maps[m.id] = m

# ----------------------------------------------------------------- story
STORY = dict(
    intros=dict(
        reception=[
            ("", "ACT I — GRIM OAK'S HOSPITAL"),
            ("", "The telephone rang just after midnight."),
            ("Susan", "Thomas, it's me. Every light in the hospital has gone out and there's something moving in the dark wards. Helen is here with me. Please — come."),
            ("Thomas", "Susan? Susan! ...The line is dead."),
            ("Thomas", "My name is Thomas Warden. I research old histories, not monsters. But my wife and daughter are somewhere in this building."),
            ("Thomas", "Keep the flashlight on. Whatever lives in this dark does not like light."),
        ],
        road=[
            ("", "ACT II — FIVE YEARS LATER"),
            ("", "We left Grim Oak that night and swore we'd never return. Helen grew quiet. Then, one autumn morning, her bed was empty."),
            ("", "She left a letter. She had gone back."),
            ("Thomas", "The whole town is dark. The monks of the Ashen Bell did this. Pick up the lantern — and find Helen."),
        ],
    ),
    act_end=[
        ("Susan", "Helen! Oh, thank God. Thomas, get us out of here — now."),
        ("", "We carried Helen out into the rain. Behind us, the hospital's windows stayed black."),
        ("", "Years later, Helen still slept with the light on."),
    ],
    endings={
        "best": ("THE OAK BLOOMS", "Every soul — in the hospital and in the town — walked out of the dark. When the Great Lantern "
                 "caught, the dead oak in the square put out a single white blossom, and the shadows let go of Helen. The Ashen Bell was never rung."),
        "good": ("DAWN OVER GRIM OAK", "The Great Lantern burns over the rooftops and the Hollow thin like morning mist. "
                 "Not everyone was found in time, but the town will light its own lamps again."),
        "bad": ("EMBERS", "The Great Lantern burns, but few were there to see it. Thomas carries Helen home through empty "
                "streets. Sometimes, in the corner of his eye, her shadow moves a moment after she does."),
    },
)

LOOKS = {'Old Maeve': 'maeve', 'Bram the Innkeeper': 'bram', 'Little Pip': 'pip', 'Sister Ilse': 'ilse',
         'Gravedigger Cole': 'cole', 'Miller Hale': 'hale'}
for mm in maps.values():
    for e in mm.ents:
        if e['t'] == 'survivor' and 'look' not in e: e['look'] = LOOKS[e['name']]
        if e['t'] == 'survivor' and e['name'] == 'Helen' and e.get('final'): e['name'] = 'Helen (grown)'

if __name__ == '__main__':
    for mm in maps.values():
        mm.validate()
        if '--dump' in sys.argv: mm.dump()
    out = dict(tiles={k: list(v) for k, v in TILES.items()}, maps={k: v.js() for k, v in maps.items()}, story=STORY,
               start='reception', act2=dict(map='road', x=2, y=5, dir='right'))
    js = "/* Grim Oak level data (generated by gen/levels.py) */\n(function(g){g.GO_DATA=" + json.dumps(out, separators=(',', ':')) + \
         ";})(typeof window!=='undefined'?window:globalThis);\n"
    open('/home/claude/grimoak/web/levels.js', 'w').write(js)
    print("maps:", list(maps), "survivors:", sum(1 for mm in maps.values() for e in mm.ents if e['t'] == 'survivor'))
