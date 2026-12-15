"""Package the validated static games and their scoped installer."""
from pathlib import Path
import json, hashlib, shutil, subprocess, tempfile
repo = Path(__file__).resolve().parents[1]
source = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=repo, text=True).strip()
archive = Path('/tmp/giorgi-mobile-games.tar.gz')
with tempfile.TemporaryDirectory(prefix='giorgi-mobile-games-') as temporary:
    stage = Path(temporary)
    (stage/'apps').mkdir()
    (stage/'deploy').mkdir()
    for name in ['khinkali-stack', 'one-more-stop']:
        shutil.copytree(repo/'dist/apps'/name, stage/'apps'/name)
        assert (stage/'apps'/name/'index.html').is_file()
    for item in (stage/'apps').rglob('*'):
        if item.is_file():
            assert not (item.name.startswith('.env') or item.suffix in ['.sqlite', '.db', '.pem', '.key']), str(item)
    shutil.copy2(repo/'deploy/install-mobile-games.sh', stage/'deploy/install-mobile-games.sh')
    (stage/'release.json').write_text(json.dumps({'source':source, 'apps':['khinkali-stack','one-more-stop']}))
    subprocess.run(['tar','-czf',str(archive),'-C',str(stage),'apps','deploy','release.json'],check=True)
metadata = {'source':source, 'path':str(archive), 'checksum':hashlib.sha256(archive.read_bytes()).hexdigest()}
Path('/tmp/giorgi-mobile-games-meta.json').write_text(json.dumps(metadata))
print(json.dumps(metadata))
