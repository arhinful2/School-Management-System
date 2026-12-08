# Sirbus Campus OS — Mobile Companion (.apk / .ipa)

Online-only HTTPS client built with React Native + Expo TypeScript (`SecureStore` encrypted tokens + rotating refresh tokens).

## Build Android `.apk` (Preview / Direct Install)
```bash
cd mobile
npm install
npx eas-cli build -p android --profile preview
```

## Build iOS `.ipa` (Production App Store / TestFlight)
```bash
npx eas-cli build -p ios --profile production
```
