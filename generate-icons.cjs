const fs = require('fs');
const path = require('path');

const resDir = path.join(__dirname, 'android/app/src/main/res');

// SVG string for the Red Heart App Icon
const svgContent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#1e1b4b"/>
      <stop offset="50%" stop-color="#0f172a"/>
      <stop offset="100%" stop-color="#030712"/>
    </linearGradient>
    <linearGradient id="heartGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#f43f5e"/>
      <stop offset="40%" stop-color="#e11d48"/>
      <stop offset="100%" stop-color="#be123c"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="128" fill="url(#bgGrad)"/>
  <g transform="translate(256, 256) scale(0.72) translate(-256, -256)">
    <path fill="url(#heartGrad)" d="M256,448l-30.8-28C116,321.2,44,255.9,44,175.4C44,110.1,95.1,59,160.4,59c36.9,0,72.3,17.2,95.6,44.1 C279.3,76.2,314.7,59,351.6,59C416.9,59,468,110.1,468,175.4c0,80.5-72,145.8-181.2,244.6L256,448z"/>
    <path fill="none" stroke="#ffffff" stroke-width="22" stroke-linecap="round" stroke-linejoin="round" d="M100,240 h65 l25,-45 l35,90 l40,-130 l35,115 l25,-30 h85" />
  </g>
</svg>`;

// Vector Drawable for Android Adaptive Icon Foreground
const icLauncherForegroundXml = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="512"
    android:viewportHeight="512">
    <path
        android:fillColor="#E11D48"
        android:pathData="M256,448l-30.8,-28C116,321.2 44,255.9 44,175.4C44,110.1 95.1,59 160.4,59c36.9,0 72.3,17.2 95.6,44.1 C279.3,76.2 314.7,59 351.6,59C416.9,59 468,110.1 468,175.4c0,80.5 -72,145.8 -181.2,244.6L256,448z"/>
    <path
        android:strokeColor="#FFFFFF"
        android:strokeWidth="20"
        android:strokeLineCap="round"
        android:strokeLineJoin="round"
        android:pathData="M100,240 h65 l25,-45 l35,90 l40,-130 l35,115 l25,-30 h85" />
</vector>`;

const icLauncherBackgroundXml = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <path
        android:fillColor="#0F172A"
        android:pathData="M0,0h108v108h-108z"/>
</vector>`;

async function applyIcons() {
  console.log('Generating Android App Icons in:', resDir);
  if (!fs.existsSync(resDir)) {
    console.error('Android res dir not found!');
    return;
  }

  // 1. Update Android vector drawables (Android 8.0 - 15.0 Adaptive Icons)
  const drawableV24 = path.join(resDir, 'drawable-v24');
  const drawable = path.join(resDir, 'drawable');
  [drawable, drawableV24].forEach(d => {
    if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'ic_launcher_foreground.xml'), icLauncherForegroundXml, 'utf8');
    fs.writeFileSync(path.join(d, 'ic_launcher_background.xml'), icLauncherBackgroundXml, 'utf8');
  });

  // 2. Render PNGs into all mipmap density folders
  const sharp = require('sharp');
  const buffer = Buffer.from(svgContent);

  const densities = [
    { dir: 'mipmap-mdpi', size: 48 },
    { dir: 'mipmap-hdpi', size: 72 },
    { dir: 'mipmap-xhdpi', size: 96 },
    { dir: 'mipmap-xxhdpi', size: 144 },
    { dir: 'mipmap-xxxhdpi', size: 192 },
  ];

  for (const { dir, size } of densities) {
    const targetDir = path.join(resDir, dir);
    if (!fs.existsSync(targetDir)) fs.mkdirSync(targetDir, { recursive: true });

    // Generate ic_launcher.png & ic_launcher_round.png
    await sharp(buffer).resize(size, size).png().toFile(path.join(targetDir, 'ic_launcher.png'));
    await sharp(buffer).resize(size, size).png().toFile(path.join(targetDir, 'ic_launcher_round.png'));
    await sharp(buffer).resize(Math.round(size * 1.5), Math.round(size * 1.5)).png().toFile(path.join(targetDir, 'ic_launcher_foreground.png'));
    console.log(`Generated ${size}x${size} icon for ${dir}`);
  }

  // 3. Ensure strings.xml has official QuickLife99 title
  const valuesDir = path.join(resDir, 'values');
  if (!fs.existsSync(valuesDir)) fs.mkdirSync(valuesDir, { recursive: true });
  const stringsXml = `<?xml version='1.0' encoding='utf-8'?>
<resources>
    <string name="app_name">QuickLife99</string>
    <string name="title_activity_main">QuickLife99</string>
    <string name="package_name">com.quicklife.app</string>
    <string name="custom_url_scheme">com.quicklife.app</string>
</resources>
`;
  fs.writeFileSync(path.join(valuesDir, 'strings.xml'), stringsXml, 'utf8');

  // 4. Inject Full Android Native Alarms, Full-Screen, Lock Screen & Notification Permissions
  const manifestPath = path.join(__dirname, 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
  if (fs.existsSync(manifestPath)) {
    let manifest = fs.readFileSync(manifestPath, 'utf8');
    const permissionsToAdd = [
      'android.permission.POST_NOTIFICATIONS',
      'android.permission.SCHEDULE_EXACT_ALARM',
      'android.permission.USE_EXACT_ALARM',
      'android.permission.WAKE_LOCK',
      'android.permission.VIBRATE',
      'android.permission.SYSTEM_ALERT_WINDOW',
      'android.permission.USE_FULL_SCREEN_INTENT',
      'android.permission.RECEIVE_BOOT_COMPLETED',
      'android.permission.FOREGROUND_SERVICE',
      'android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS',
      'android.permission.ACCESS_NETWORK_STATE',
      'android.permission.INTERNET'
    ];

    let addedCount = 0;
    for (const perm of permissionsToAdd) {
      const permTag = `<uses-permission android:name="${perm}" />`;
      if (!manifest.includes(perm)) {
        manifest = manifest.replace('<application', `    ${permTag}\n    <application`);
        addedCount++;
      }
    }

    if (manifest.includes('android:name=".MainActivity"') && !manifest.includes('showWhenLocked')) {
      manifest = manifest.replace(
        'android:name=".MainActivity"',
        'android:name=".MainActivity"\n            android:showWhenLocked="true"\n            android:turnScreenOn="true"'
      );
    }

    fs.writeFileSync(manifestPath, manifest, 'utf8');
    console.log(`Injected ${addedCount} native permissions & lockscreen flags into AndroidManifest.xml`);
  }

  // 5. Update build.gradle to versionCode 102, versionName "1.0.2", and permanent signing config
  const gradlePath = path.join(__dirname, 'android', 'app', 'build.gradle');
  if (fs.existsSync(gradlePath)) {
    let gradle = fs.readFileSync(gradlePath, 'utf8');
    gradle = gradle.replace(/versionCode\s+\d+/, 'versionCode 102');
    gradle = gradle.replace(/versionName\s+["'][^"']+["']/, 'versionName "1.0.2"');

    // AGP 9 removed proguard-android.txt; always ensure proguard-android-optimize.txt is used
    gradle = gradle.replace(/proguard-android\.txt/g, 'proguard-android-optimize.txt');

    // Safely inject permanent signing config without replacing Capacitor's buildTypes block
    const keystorePath = path.join(__dirname, 'quicklife-release.keystore');
    if (!gradle.includes('signingConfigs {') && fs.existsSync(keystorePath)) {
      const signingConfigsBlock = `    signingConfigs {
        release {
            storeFile rootProject.file('../quicklife-release.keystore')
            storePassword 'quicklife123'
            keyAlias 'quicklife'
            keyPassword 'quicklife123'
        }
    }
`;
      if (gradle.match(/\n\s*buildTypes\s*\{/)) {
        gradle = gradle.replace(/(\n)(\s*buildTypes\s*\{)/, `$1${signingConfigsBlock}$2`);
        // Assign signingConfig to release buildType
        if (gradle.match(/buildTypes\s*\{[\s\S]*?release\s*\{/)) {
          gradle = gradle.replace(/(buildTypes\s*\{[\s\S]*?release\s*\{)/, `$1\n            signingConfig signingConfigs.release`);
        }
        // Assign same signingConfig to debug buildType so debug APK updates seamlessly too
        if (gradle.match(/buildTypes\s*\{[\s\S]*?debug\s*\{/)) {
          gradle = gradle.replace(/(buildTypes\s*\{[\s\S]*?debug\s*\{)/, `$1\n            signingConfig signingConfigs.release`);
        } else {
          gradle = gradle.replace(/(buildTypes\s*\{)/, `$1\n        debug {\n            signingConfig signingConfigs.release\n        }`);
        }
        console.log('Injected permanent release keystore into android/app/build.gradle');
      }
    }

    fs.writeFileSync(gradlePath, gradle, 'utf8');
    console.log('Updated android/app/build.gradle to versionCode 102 and versionName 1.0.2');
    console.log('--- buildTypes preview ---');
    const btIdx = gradle.indexOf('signingConfigs');
    if (btIdx !== -1) console.log(gradle.slice(btIdx, btIdx + 600));
  }

  console.log('ALL ANDROID LAUNCHER ICONS, STRINGS AND NATIVE PERMISSIONS SUCCESSFULLY CONFIGURED!');
}

applyIcons().catch(console.error);

