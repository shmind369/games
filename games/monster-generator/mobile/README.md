# Monster Generator iOS アプリ(広告つき)

Webアプリ(`../index.html` ほか)を [Capacitor](https://capacitorjs.com/) でiOSアプリに包み、Google AdMob の広告を表示します。
ここにあるのは**アプリの土台(設定・ビルド用スクリプト・広告とファイル保存のつなぎ込み)**です。iOSアプリのビルドはMacとXcodeが必要なため、この環境では実行・確認していません。以下の手順は、お手元のMacで進めてください。

## 先に決めておくこと・用意するもの

| もの | 内容 |
|---|---|
| Mac + Xcode | iOSアプリのビルドに必須(Xcode 16以降を想定) |
| Apple Developer Program | 年額 11,800円(2025年時点)。App Store公開に必須 |
| AdMob アカウント | https://admob.google.com/ で無料登録。アプリとして登録し、広告ユニットを作る |
| バンドルID | 例: `com.あなたの名前.monstergenerator`(`capacitor.config.json` の `appId`)。公開後は変えられません |
| プライバシーポリシーのURL | AdMob・App Storeどちらにも必要。`../privacy.html` を公開すればそのURLが使えます(連絡先の記入が必要) |
| アプリアイコン | 1024 x 1024 px のPNG(透過なし) |

## 手順

### 1. 依存パッケージを入れる(Mac)

```sh
cd games/monster-generator/mobile
npm install
```

### 2. バンドルIDと名前を決める

`capacitor.config.json` の `appId` と `appName` を書き換えます。

### 3. iOSプロジェクトを作る(最初の1回)

```sh
npm run build:web          # ../ の Web アプリを www/ にコピー
npx cap add ios            # ios/ フォルダ(Xcodeプロジェクト)ができる
```

以後、Webアプリを変更したら `npm run sync` で反映します。

### 4. Info.plist に広告用の項目を足す(Xcodeで `ios/App/App/Info.plist`)

| キー | 値 |
|---|---|
| `GADApplicationIdentifier` | AdMobのアプリID(`ca-app-pub-xxxxxxxxxxxxxxxx~yyyyyyyyyy`)。**テスト中はGoogleのテスト用 `ca-app-pub-3940256099942544~1458002511`** |
| `NSUserTrackingUsageDescription` | 例: `広告をあなたに合ったものにするために、アプリの利用状況を使用します。許可しなくてもアプリはすべて使えます。` |
| `SKAdNetworkItems` | Googleが案内している一覧をそのまま貼る: https://developers.google.com/admob/ios/choose-networks |

(プラグインの詳しい説明: https://github.com/capacitor-community/admob)

### 5. 広告ユニットIDを差し替える

`../native.js` の先頭にある設定です。

```js
testing: true,                                       // リリース前に false にする
banner: 'ca-app-pub-3940256099942544/2934735716',    // ← あなたのバナー広告ユニットID
interstitial: 'ca-app-pub-3940256099942544/4411468910', // ← あなたのインタースティシャル広告ユニットID
```

- 開発中は必ず**テスト広告**(今の値のまま)で動かしてください。自分のIDで本物の広告を何度も表示・タップすると、アカウント停止の原因になります。
- 子ども向けのアプリとして出す場合は `tagForChildDirectedTreatment: true` にします(広告の種類が制限されます)。

### 6. 動かして確認する

```sh
npm run open               # Xcodeが開く
```

Xcodeで実機(またはシミュレータ)を選んで実行します。確認すること:
- 起動後、(初回は)同意フォーム(EU等)と「トラッキングの許可」ダイアログが出る
- 画面の下にテスト広告のバナーが出て、アプリの画面(ボタンの行)が広告に隠れない
- 「ランダム生成」などを何回か押すと、まれに全画面の広告が出る(起動から90秒後・150秒以上あけて・6操作ごと。値は `native.js` で変えられます)
- 「GLB出力」「図鑑登録 → JSONを保存」で共有シート(ファイルに保存 / AirDrop など)が開く
- 画面下の余白: バナーがホームインジケータにかぶる/浮く場合は、`../index.html` の `--ad-inset`(CSS変数)で調整します

### 7. App Store に出す

1. Xcodeでアイコンを設定(`npx @capacitor/assets generate --ios` で1024pxの画像から一式を作れます)
2. `native.js` の `testing: false` と本番の広告ユニットID、Info.plist の本番のアプリIDに変更
3. Xcode の Product > Archive → TestFlight で確認 → App Store Connect で審査に提出
4. App Store Connect の「Appのプライバシー」に、広告のためにデータを使うことを申告する(下の表)

#### 「Appのプライバシー」の申告の目安(AdMobを使う場合)

| 項目 | 目安 |
|---|---|
| 広告ID | 収集する(サードパーティの広告のため、トラッキングに使用) |
| 利用状況データ(広告のやり取り) | 収集する(サードパーティの広告のため) |
| 診断(クラッシュ・パフォーマンス) | 収集する(AdMobのSDKが収集) |
| 位置情報 | おおよその位置(IPアドレスから。広告配信のため) |
| トラッキング | 使用する(`NSUserTrackingUsageDescription` が必要) |

最新の内容は Google の案内( https://developers.google.com/admob/ios/privacy/strategies )で確認してください。

## アプリでの広告の出し方(`native.js`)

- **バナー**: 画面の下に常時。ページの高さを自動で縮めて、広告にボタンが隠れないようにします(`--ad-h`)。
- **全画面広告**: 「ランダム生成」「図鑑登録」「GLB出力」を数えて、**6回ごとに最大1回**。起動から90秒は出さず、前の広告から150秒はあけ、ダイアログが開いているときは出しません。
- **同意とトラッキング**: EU等では Google の同意フォーム(UMP)、iOSでは「トラッキングの許可」(ATT)を、広告を始める前に表示します。
- **ファイル保存**: iOSのWebViewでは `<a download>` が使えないため、ファイルを一時フォルダに書いてから共有シートを開きます。

## 仕組みと注意

- Webアプリ(ブラウザ版)には広告は出ません。`native.js` はiOSアプリの中でだけ動きます。
- ドット文字のフォント(DotGothic16)はアプリに同梱しているので、オフラインでも表示されます(SIL Open Font License)。
- 広告の収益を得るには、AdMobの支払い設定(住所・税情報・銀行口座)が必要です。
- 将来「広告を消す」課金を足す場合は、StoreKit(アプリ内課金)のプラグインを追加し、購入済みなら `native.js` の `startAds()` を呼ばないようにします(未実装)。

## ファイル

```
mobile/
  package.json            依存パッケージ(Capacitor 7, AdMob, Filesystem, Share, StatusBar)
  capacitor.config.json   アプリID・名前・iOS設定(appId を書き換える)
  scripts/build-web.mjs   ../ のWebアプリを www/ にコピー
  .gitignore              node_modules / www / Pods など
  (ios/ は `npx cap add ios` で作られます。コミットするかはお好みで)
../native.js              広告・同意・ファイル保存のつなぎ込み(ブラウザでは何もしない)
../privacy.html           プライバシーポリシーのひな形(連絡先を記入して公開)
```
