# 曲の 作り方（オリジナル・サンプル素材なし・numpy で 合成）
元の 場所：/home/claude/ui-refresh/audio-src/（ここは 写し）
    python3 brain_tracks.py hitofude        # out/hitofude.wav
    ffmpeg -i out/hitofude.wav -ac 1 -c:a aac -b:a 56k -movflags +faststart ../../audio/hitofude.m4a
