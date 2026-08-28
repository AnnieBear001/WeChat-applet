"""Fix corrupted JS files — revert } that was incorrectly changed to }, by sed"""
import os, re

ROOT = r'd:\dreambig\开干吧少女小程序'
PAGES = os.path.join(ROOT, 'pages')

FILES = [
    'pages/health/diet.js', 'pages/health/exercise.js', 'pages/health/psychology.js',
    'pages/wealth/study.js', 'pages/wealth/creation.js', 'pages/wealth/invest.js',
    'pages/relations/family.js', 'pages/relations/friends.js', 'pages/relations/colleagues.js',
    'pages/leaderboard/index.js', 'pages/shop/index.js'
]

for rel in FILES:
    path = os.path.join(ROOT, rel)
    with open(path, 'r', encoding='utf-8') as f:
        lines = f.readlines()

    fixed = []
    for i, line in enumerate(lines):
        # Check if next non-empty line starts with '  onShareAppMessage'
        # or '  onShareTimeline' or '  //'
        # If so, this line should keep the comma (it's the last function before share methods)
        next_line = ''
        if i + 1 < len(lines):
            next_line = lines[i + 1].strip()

        # The bad sed turned ALL `  }\n` into `  },\n`
        # We only want comma on the LAST function closing before share methods
        # Pattern: `  },` should be `  }` EXCEPT when followed by share or comment

        if line.rstrip('\n\r') == '  },':
            # Check if next meaningful line is share-related
            is_before_share = (
                'onShareAppMessage' in next_line or
                'onShareTimeline' in next_line or
                next_line.startswith('// ═══════') or
                next_line.startswith('// ├') or
                next_line.startswith('// ─')
            )
            if is_before_share:
                fixed.append(line)
            else:
                fixed.append('  }\n')
        else:
            fixed.append(line)

    with open(path, 'w', encoding='utf-8') as f:
        f.writelines(fixed)
    print(f'[FIXED] {rel}')
