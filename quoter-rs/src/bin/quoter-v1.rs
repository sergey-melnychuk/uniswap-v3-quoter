use alloy::{
    primitives::{address, aliases::U24, U160, U256},
    providers::{Provider, ProviderBuilder},
    sol,
    sol_types::SolCall,
};
use eyre::Result;

// Define the Quoter contract ABI
sol! {
    interface IQuoter {
        function quoteExactInputSingle(
            address tokenIn,
            address tokenOut,
            uint256 amountIn,
            uint24 fee,
            uint160 sqrtPriceLimitX96
        )
            external
            returns (
                uint256 amountOut
            );
    }
}

#[tokio::main]
async fn main() -> Result<()> {
    dotenv::dotenv().ok();
    let url = std::env::var("URL")?;
    let provider = ProviderBuilder::new().connect_http(url.parse()?);

    // Contract addresses on Ethereum mainnet (Uniswap V3)
    let quoter_address = address!("0xb27308f9F90D607463bb33eA1BeBb41C27CE5AB6"); // QuoterV2 for Uniswap V3
    let usdc_address = address!("0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48"); // USDC
    let weth_address = address!("0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2"); // WETH

    // Prepare parameters for 1 USDC (6 decimals) to WETH
    let amount_in = U256::from(1_000_000); // 1 USDC = 1,000,000 (6 decimals)

    println!("Querying Uniswap V3 for 1 USDC -> WETH conversion...");

    // Create the call
    let call = IQuoter::quoteExactInputSingleCall {
        tokenIn: usdc_address,
        tokenOut: weth_address,
        amountIn: amount_in,
        fee: U24::from(3000),
        sqrtPriceLimitX96: U160::ZERO,
    };
    let calldata = call.abi_encode();

    // Make the call using provider.call
    match provider
        .call(
            alloy::rpc::types::eth::TransactionRequest::default()
                .to(quoter_address)
                .input(calldata.into()),
        )
        .await
    {
        Ok(result) => {
            // Decode the result
            match IQuoter::quoteExactInputSingleCall::abi_decode_returns(&result) {
                Ok(amount_out) => {
                    // Convert amounts to human readable format
                    let usdc_amount = 1.0; // 1 USDC
                    let weth_amount = format_weth_amount(amount_out);

                    // Calculate price
                    let price_per_eth = usdc_amount / weth_amount;

                    println!("✅ Quote successful!");
                    println!("📊 Results:");
                    println!("   Input: {:.6} USDC", usdc_amount);
                    println!("   Output: {:.8} WETH", weth_amount);
                    println!("   Price: ${:.2} per ETH", price_per_eth);
                }
                Err(e) => {
                    println!("❌ Error decoding result: {}", e);
                }
            }
        }
        Err(e) => {
            println!("❌ Error calling quoter: {}", e);

            // Common error cases
            if e.to_string().contains("STF") {
                println!("💡 This might indicate insufficient liquidity or invalid parameters");
            }
        }
    }

    let slippage =
        check_price_manipulation(&provider, usdc_address, weth_address, amount_in).await?;
    println!("Slippage: {slippage}");

    Ok(())
}

// Helper function to format WETH amount (18 decimals)
fn format_weth_amount(amount: U256) -> f64 {
    let eth_decimals = 1e18;
    amount.to::<u128>() as f64 / eth_decimals
}

// Alternative implementation with error handling for manipulation detection
async fn check_price_manipulation(
    provider: &impl Provider,
    token_in: alloy::primitives::Address,
    token_out: alloy::primitives::Address,
    test_amount: U256,
) -> Result<f64> {
    let quoter_address = address!("0x61fFE014bA17989E743c5F6cB21bF9697530B21e");

    // Step 1: Get quote for buying
    let buy_call = IQuoter::quoteExactInputSingleCall {
        tokenIn: token_in,
        tokenOut: token_out,
        amountIn: test_amount,
        fee: U24::from(3000),
        sqrtPriceLimitX96: U160::ZERO,
    };
    let buy_calldata = buy_call.abi_encode();
    let buy_result = provider
        .call(
            alloy::rpc::types::eth::TransactionRequest::default()
                .to(quoter_address)
                .input(buy_calldata.into()),
        )
        .await?;
    let buy_amount_out = IQuoter::quoteExactInputSingleCall::abi_decode_returns(&buy_result)?;

    // Step 2: Get quote for selling back
    let sell_call = IQuoter::quoteExactInputSingleCall {
        tokenIn: token_out,
        tokenOut: token_in,
        amountIn: buy_amount_out,
        fee: U24::from(3000),
        sqrtPriceLimitX96: U160::ZERO,
    };
    let sell_calldata = sell_call.abi_encode();
    let sell_result = provider
        .call(
            alloy::rpc::types::eth::TransactionRequest::default()
                .to(quoter_address)
                .input(sell_calldata.into()),
        )
        .await?;
    let sell_amount_out = IQuoter::quoteExactInputSingleCall::abi_decode_returns(&sell_result)?;

    // Step 3: Calculate slippage
    let initial_amount = test_amount.to::<u128>() as f64;
    let final_amount = sell_amount_out.to::<u128>() as f64;

    let slippage = ((initial_amount - final_amount) / initial_amount) * 100.0;

    println!("🔍 Manipulation Check:");
    println!("   Initial: {:.2}", initial_amount / 1_000_000.0); // Assuming USDC
    println!("   Final: {:.2}", final_amount / 1_000_000.0);
    println!("   Slippage: {:.2}%", slippage);

    if slippage > 2.0 {
        println!("⚠️  HIGH MANIPULATION RISK!");
    } else {
        println!("✅ Pool appears stable");
    }

    Ok(slippage)
}
