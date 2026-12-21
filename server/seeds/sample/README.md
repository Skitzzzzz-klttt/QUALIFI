# Qualifi sample data

Each JSON file is an array named after one MongoDB collection. The files use MongoDB Extended JSON v2. Read them with an Extended JSON aware importer to preserve ObjectId, Date and Decimal128. Plain JSON.parse leaves those values wrapped.

All 44 records are fictional. The mock identities cannot sign in. The example.org links, course checks and PDF metadata are placeholders. No files or accounts are bundled.

## Check the fixtures

Run `node verify.mjs` from this folder with Node.js 20 or newer. No packages or database connection are needed. The script checks references, uniqueness, notification ownership, date ordering and sample matches. It does not insert records.

## Walk through the demo

1. Select Maya Chen and Junior Frontend Developer. HTML and CSS meet the minimum. JavaScript is level 1 and the role asks for 2. React is preferred. The result is 2/3 (67%) with a separate six-month experience gap.
2. Follow the JavaScript skill ID into courses.coverage to find JavaScript Forms Lab. Maya has started the tutorial. The test changes her level to 2 in memory only and confirms 100% required skill coverage.
3. Try Sam Rivera and UI Engineer for an unconfirmed TypeScript level. Try Digital Studio Trainee for no mandatory skills. Show no percentage for that listing.
4. Open Maya's application notification. Its targetId points to her Web Content Assistant application. Other notifications target jobs or learningProgress according to type.

## Optional database import

Use a fresh, disposable development database. From this folder in PowerShell, with MongoDB Database Tools installed and a local MongoDB server running, run the following once. The fixed IDs make repeat inserts fail on duplicates. The command does not clear existing data or create application indexes.

```powershell
foreach ($collection in 'skills','profiles','jobs','courses','savedJobs','applications','learningProgress','documents','notifications') {
    mongoimport --db qualifi_sample --collection $collection --file "$collection.json" --jsonArray --stopOnError
    if ($LASTEXITCODE -ne 0) { throw "Import stopped at $collection" }
}
```
