# 映像確認用オーバーレイ

完成映像と「カット表」(cuts.json)から、番号入りの REVIEW 映像と、番号なしの FINAL 映像を作ります。必要なもの: ffmpeg、Python 3、Pillow。

    python3 review.py render cuts.json 完成映像.mp4 --out 出力フォルダ      # REVIEW と FINAL
    python3 review.py render cuts.json 完成映像.mp4 --mode review           # 片方だけ(review / final)
    python3 review.py at    cuts.json CUT08 66                               # 場所と編集データ、前後のキー
    python3 review.py sheet cuts.json 完成映像.mp4 CUT12 30-45 --out a.png  # その範囲の静止画
    python3 review.py when  cuts.json 38.2                                   # 映像の秒からカット番号へ

## 番号の決まり
- フレームは各カットの先頭が 0(モーションエディタと同じ)。
- 長さ120のカットで映像に出るのは 0〜119。エディタの 120 は、次のカットの 0 と同じ瞬間です。
- カット番号は cuts.json の id で決まります。長さを変えても、途中に足しても、ほかの番号は変わりません。足すときは「07A」のような番号にします。

## 別の作品で使う
cuts.json を作品ごとに作ります。edit(編集データ)と name は省略できます。

    {"fps": 30, "first_frame": 0, "cuts": [{"id": "01", "name": "対峙", "frames": 180, "edit": "edit/Duel_Cut01.json"}]}

映像とカット表の長さや fps が合わないときは、番号がずれた映像を作らずに止まります。表示は画面の下に足した帯です(縦動画は2段)。--place corner で左下に重ねる形にもできます。
