# Roptır · تطبيق الأندرويد

التطبيق «غلاف» رسمي (Trusted Web Activity) بيفتح اللعبة من سيرفرنا على Hetzner، على كامل الشاشة وبالعرض. اللعبة نفسها ما بتنحط جوّا التطبيق، فأي تحديث بنرفعو عالسيرفر بيوصل للتطبيق دغري، بلا تحديث بالمتجر.

## البناء
بدّو Android SDK (platform 35 و build-tools 35) و JDK 17 أو أحدث.

```
cd android
ROPTR_KEYSTORE=/مكان/آمن/roptr.jks ROPTR_KEY_PASS=… gradle bundleRelease   # ملف المتجر (.aab)
gradle assembleDebug                                                       # نسخة تجربة (.apk)
```

## مفتاح التوقيع
- ملف المفتاح (`roptr.jks`) وكلمة سرّو **ما بينحطّو بالريبو أبداً**.
- بعد ما ينعمل، بصمة SHA-256 تبعو (وبصمة Google Play App Signing) بتنحط بإعداد `ROPTR_ANDROID_SHA256` بـ Coolify، مفصولين بفاصلة. السيرفر بيعرضها على `/.well-known/assetlinks.json`، وهيك التطبيق بيفتح بلا شريط عنوان.

## المتجر
كل النصوص والصور بـ [store/](store/). ⚠️ ما في رفع على Google Play إلا بعد كلمة «ارفع».
