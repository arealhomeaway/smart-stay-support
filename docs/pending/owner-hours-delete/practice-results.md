Practice Dec 14 on the test home (program e341b2b0…), as the test homeowner, inside one transaction that was rolled back (nothing saved):
- Deleting an edited entry archived it and its 2 earlier versions; current entries 7 -> 6; 1 audit row.
- Deleting it again was refused ("That entry is not available").
- A staff account was refused ("That participation program is not available to you").
