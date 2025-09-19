import { createPublicClient, http, parseUnits, formatUnits } from 'viem'
import { mainnet } from 'viem/chains'
import 'dotenv/config'
import keccak from 'keccak'

function toChecksumAddress(address) {
  address = address.toLowerCase().replace('0x', '')
  var hash = keccak('keccak256').update(address).digest('hex')
  var ret = '0x'

  for (var i = 0; i < address.length; i++) {
    if (parseInt(hash[i], 16) >= 8) {
      ret += address[i].toUpperCase()
    } else {
      ret += address[i]
    }
  }

  return ret
}

// Contract addresses on Ethereum mainnet
const QUOTER_V2_ADDRESS = toChecksumAddress('0x61fFE014bA17989E743c5F6cB21bF9697530B21e')
const USDC_ADDRESS = toChecksumAddress('0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48')
const WETH_ADDRESS = toChecksumAddress('0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2')

// QuoterV2 ABI - only the function we need
const QUOTER_ABI = [
  {
    inputs: [
      {
        components: [
          { name: 'tokenIn', type: 'address' },
          { name: 'tokenOut', type: 'address' },
          { name: 'amountIn', type: 'uint256' },
          { name: 'fee', type: 'uint24' },
          { name: 'sqrtPriceLimitX96', type: 'uint160' }
        ],
        name: 'params',
        type: 'tuple'
      }
    ],
    name: 'quoteExactInputSingle',
    outputs: [
      { name: 'amountOut', type: 'uint256' },
      { name: 'sqrtPriceX96After', type: 'uint160' },
      { name: 'initializedTicksCrossed', type: 'uint32' },
      { name: 'gasEstimate', type: 'uint256' }
    ],
    stateMutability: 'nonpayable',
    type: 'function'
  }
]

async function main() {
  // Create public client (no wallet needed for read operations)
  const client = createPublicClient({
    chain: mainnet,
    transport: http(process.env.URL)
  })

  // Prepare parameters for 1 USDC to WETH conversion
  const amountIn = parseUnits('1', 6) // 1 USDC (6 decimals)
  const fee = 500 // 0.05% fee tier
  
  const params = {
    tokenIn: USDC_ADDRESS,
    tokenOut: WETH_ADDRESS,
    amountIn: amountIn,
    fee: fee,
    sqrtPriceLimitX96: 0n // No price limit
  }

  console.log('🔍 Querying Uniswap V3 for 1 USDC -> WETH conversion...')

  try {
    // Make static call to quoter contract
    const result = await client.readContract({
      address: QUOTER_V2_ADDRESS,
      abi: QUOTER_ABI,
      functionName: 'quoteExactInputSingle',
      args: [params]
    })

    const [amountOut, sqrtPriceX96After, initializedTicksCrossed, gasEstimate] = result

    // Convert to human-readable format
    const usdcAmount = 1.0
    const wethAmount = parseFloat(formatUnits(amountOut, 18))
    const pricePerEth = usdcAmount / wethAmount

    console.log('✅ Quote successful!')
    console.log('📊 Results:')
    console.log(`   Input: ${usdcAmount.toFixed(6)} USDC`)
    console.log(`   Output: ${wethAmount.toFixed(8)} WETH`)
    console.log(`   Price: $${pricePerEth.toFixed(2)} per ETH`)
    console.log(`   Ticks crossed: ${initializedTicksCrossed}`)
    console.log(`   Gas estimate: ${gasEstimate.toString()}`)
    console.log(`   Final sqrt price: ${sqrtPriceX96After.toString()}`)

    // Calculate actual price from sqrtPriceX96After
    // sqrtPriceX96 = sqrt(price) * 2^96 where price = token1/token0
    // For USDC->WETH: token0=USDC, token1=WETH, so price = WETH/USDC
    const Q96 = 2n ** 96n
    const sqrtPrice = Number(sqrtPriceX96After) / Number(Q96)
    const rawPrice = sqrtPrice ** 2

    // Since USDC (6 decimals) < WETH (18 decimals) in address ordering, USDC is token0
    // rawPrice gives us WETH/USDC ratio, but we need to adjust for decimals
    // Final price should be USDC per WETH
    const actualPrice = 1 / (rawPrice / (10 ** (18 - 6)))
    console.log(`   Calculated price from sqrt: ${actualPrice.toFixed(2)} USDC per WETH`)

  } catch (error) {
    console.error('❌ Error calling quoter:', error.message)
    
    if (error.message.includes('STF')) {
      console.log('💡 This might indicate insufficient liquidity or invalid parameters')
    }
    
    // Try alternative approach with simpler ABI
    console.log('🔄 Trying alternative method...')
    await trySimpleQuote(client)
  }
}

// Alternative approach with simpler function signature
async function trySimpleQuote(client) {
  // Simple QuoterV1-style ABI (sometimes works when struct version doesn't)
  const SIMPLE_QUOTER_ABI = [
    {
      inputs: [
        { name: 'tokenIn', type: 'address' },
        { name: 'tokenOut', type: 'address' },
        { name: 'fee', type: 'uint24' },
        { name: 'amountIn', type: 'uint256' },
        { name: 'sqrtPriceLimitX96', type: 'uint160' }
      ],
      name: 'quoteExactInputSingle',
      outputs: [{ name: 'amountOut', type: 'uint256' }],
      stateMutability: 'nonpayable',
      type: 'function'
    }
  ]

  try {
    const amountIn = parseUnits('1', 6)
    
    const result = await client.readContract({
      address: QUOTER_V2_ADDRESS,
      abi: SIMPLE_QUOTER_ABI,
      functionName: 'quoteExactInputSingle',
      args: [USDC_ADDRESS, WETH_ADDRESS, 3000, amountIn, 0n]
    })

    const wethAmount = parseFloat(formatUnits(result, 18))
    console.log('✅ Simple quote successful!')
    console.log(`📊 Output: ${wethAmount.toFixed(8)} WETH`)

  } catch (error) {
    console.error('❌ Simple quote also failed:', error.message)
  }
}

// Function for manipulation detection (your original use case)
async function checkPriceManipulation(client, tokenIn, tokenOut, testAmountUSD = 10000) {
  console.log(`🔍 Testing price manipulation with $${testAmountUSD} trade...`)
  
  try {
    const testAmount = parseUnits(testAmountUSD.toString(), 6) // Assuming USDC input
    
    // Step 1: Quote buying
    const buyParams = {
      tokenIn: tokenIn,
      tokenOut: tokenOut,
      amountIn: testAmount,
      fee: 3000,
      sqrtPriceLimitX96: 0n
    }

    const buyResult = await client.readContract({
      address: QUOTER_V2_ADDRESS,
      abi: QUOTER_ABI,
      functionName: 'quoteExactInputSingle',
      args: [buyParams]
    })

    // Step 2: Quote selling back
    const sellParams = {
      tokenIn: tokenOut,
      tokenOut: tokenIn,
      amountIn: buyResult[0], // Use amountOut from buy
      fee: 3000,
      sqrtPriceLimitX96: 0n
    }

    const sellResult = await client.readContract({
      address: QUOTER_V2_ADDRESS,
      abi: QUOTER_ABI,
      functionName: 'quoteExactInputSingle',
      args: [sellParams]
    })

    // Step 3: Calculate slippage
    const initialAmount = parseFloat(formatUnits(testAmount, 6))
    const finalAmount = parseFloat(formatUnits(sellResult[0], 6))
    const slippage = ((initialAmount - finalAmount) / initialAmount) * 100

    console.log('🔍 Manipulation Check Results:')
    console.log(`   Initial: $${initialAmount.toFixed(2)}`)
    console.log(`   Final: $${finalAmount.toFixed(2)}`)
    console.log(`   Slippage: ${slippage.toFixed(2)}%`)
    console.log(`   Amount lost: $${(initialAmount - finalAmount).toFixed(2)}`)
    
    if (slippage > 2) {
      console.log('⚠️  HIGH MANIPULATION RISK!')
      return { isHighRisk: true, slippage }
    } else {
      console.log('✅ Pool appears stable')
      return { isHighRisk: false, slippage }
    }

  } catch (error) {
    console.error('❌ Manipulation check failed:', error.message)
    return { error: error.message }
  }
}

// Example usage with manipulation detection
async function runManipulationTest() {
  const client = createPublicClient({
    chain: mainnet,
    transport: http(process.env.RPC_URL)
  })

  // Test USDC -> WETH pool for manipulation
  await checkPriceManipulation(client, USDC_ADDRESS, WETH_ADDRESS, 10000)
}

// Run the main function
main().catch(console.error)

// Uncomment to run manipulation test
runManipulationTest().catch(console.error)
