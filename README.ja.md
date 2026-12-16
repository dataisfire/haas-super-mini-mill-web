# Haas Super Mini Mill シミュレーター

[neka-nat/haasvf2-web](https://github.com/neka-nat/haasvf2-web/tree/422b43a) を元に、2024 年に再設計された **Super Mini Mill（SMINIMILL）** 向けに変更したローカル版です。画面と操作ガイドは英語です。

![Super Mini Mill と操作盤](docs/simulator.png)

## 起動と確認

Windows の `release` フォルダーにある [Super-Mini-Mill-Simulator.html](release/Super-Mini-Mill-Simulator.html) を、WebGL 2 に対応した Edge または Chrome で開きます。シミュレーターはオフラインで動作します。付属の PDF を参照する場合は、HTML と同じ場所に `references` フォルダーを残してください。

- **CYCLE START** で O01001 のポケット加工と 4 か所の穴あけを開始します。**FEED HOLD** で一時停止できます。
- **Top → Measure surface** でポケットの底と上面を指定すると、高さの差は 5.00 mm になります。
- O01005 では、X・Y 軸の全ストロークと T01・T31 の交換を確認できます。**SMTC** で工具交換機の内部、**CURRENT COMMANDS → Tool Table** でポケットの割り当てを表示します。
- **Machine specs → Haas sources** にメーカー資料へのリンクがあります。標準主軸は 10,000 rpm、オプションは 15,000 rpm です。付属のサンプルでは設定 9 を MM にしてください。

モデルの移動量は 16 × 14 × 15 インチで、工具交換機は 30 ポケットと主軸の 1 本に対応します。旧型の仕様とは異なります。[寸法と出典](docs/machine.md)、[操作ガイド](docs/operation.md)、[ビルドとテスト](README.md#build-and-test) も参照してください。

学習・可視化用の非公式シミュレーターです。実機の制御、加工プログラムの検証、安全性の判断には使用できません。
