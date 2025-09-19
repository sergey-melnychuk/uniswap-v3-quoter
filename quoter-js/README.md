quoter-js
=========

```
echo "URL=..." > .env
npm i
node main.js
```

```
🔍 Querying Uniswap V3 for 1 USDC -> WETH conversion...
🔍 Testing price manipulation with $10000 trade...
✅ Quote successful!
📊 Results:
   Input: 1.000000 USDC
   Output: 0.00021974 WETH
   Price: $4550.77 per ETH
   Ticks crossed: 1
   Gas estimate: 81976
   Final sqrt price: 1174750330684729824302384222630298
   Calculated price from sqrt: 4548.50 USDC per WETH
🔍 Manipulation Check Results:
   Initial: $10000.00
   Final: $9939.75
   Slippage: 0.60%
   Amount lost: $60.25
✅ Pool appears stable
```

