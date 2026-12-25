import os
CH=os.environ.get('CH','nagahide')
C=dict(
 nobunaga=dict(file='Nobunaga',cloth='353337',plate='3e3c44',lace='d3ab5c',tie='d3ab5c'),
 katsuie=dict(file='Katsuie',cloth='36426a',plate='35426c',lace='c08d4c',arm='2f3040',boot='3c4259',hak='394668',shoe='34333f',obi='c0914a',trim='d3a552',ltr='d3a552',knot='bun',tie='c9a04e',beard=1,mush='thick'),
 nagahide=dict(file='Nagahide',coat='7f58a4',light='dcc6e6',trim='c9a8d4',cloth='2c2b3a',plate='34344a',lace='c48a5a',ctrim='b48ac0',mon='a65fb4',knot='fan',tie='e6ddd6',goatee=1,mush='nobu'),
 tokichiro=dict(file='Tokichiro',coat='dcb046',light='f7e08c',trim='efc95c',cloth='2c2b36',plate='38363f',lace='c98f3e',ctrim='d0a04a',mon='d3a03c',knot='',tie='e9e2d8',goatee=.55,mush='thin'),
 mitsuhide=dict(file='Mitsuhide',coat='5279bc',light='dde6f4',trim='a9c0e6',cloth='2a2b3c',plate='33364a',lace='a9a3a8',ctrim='a4a6b8',mon='c99a55',knot='bun',tie='dcdce4',mush=''),
 ieyasu=dict(file='Ieyasu',coat='6a683b',light='c9ab4e',trim='c69a3e',cloth='2e2d33',plate='36363a',lace='c8983f',ctrim='c69a3e',mon='d3a03c',knot='bun',tie='cfa04a',mush=''),
 katsumasa=dict(file='Katsumasa',coat='8f8893',light='ded6da',trim='bdb4bd',cloth='2b2b39',plate='34343f',lace='b9a08c',ctrim='a89ea6',mon='8f8496',knot='fan',tie='e6ddd6',goatee=.5,mush='nobu'),
)[CH]
