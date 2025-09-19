quoter-rs
=========

```
echo "URL=..." > .env
cargo run --bin quoter-v2
```

```
...
Querying Uniswap V3 for 1 USDC -> WETH conversion...
✅ Quote successful!
📊 Results:
   Input: 1.000000 USDC
   Output: 0.00021962 WETH
   Price: $4553.42 per ETH
   Ticks crossed: 1
   Gas estimate: 82274
   Final sqrt price: 1175880315698369555381047332667910
   Effective price from sqrt: $4539.76 per ETH
🔍 Manipulation Check:
   Initial: 1.00
   Final: 0.99
   Slippage: 0.60%
✅ Pool appears stable
Slippage: 0.5992
```

