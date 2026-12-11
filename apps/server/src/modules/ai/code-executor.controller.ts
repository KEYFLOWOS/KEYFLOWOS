import { Body, Controller, Headers, HttpCode, Post } from '@nestjs/common';
import { CodeExecutorService } from './code-executor.service';
import { CodeExecutorToolBridgeDto } from './dto/code-executor.dto';
import { Public } from '../../core/auth/public.decorator';

/**
 * Tool bridge for the E2B code-execution backend. Public by necessity (E2B
 * microVMs cannot send user JWTs); every call is authenticated by a one-time
 * execution token minted by CodeExecutorService for the lifetime of a single
 * execution — no token, no tools.
 */
@Controller('code-executor')
export class CodeExecutorController {
  constructor(private readonly executor: CodeExecutorService) {}

  @Public('Sandbox tool bridge verified via bridge token')
  @Post('tool-bridge')
  @HttpCode(200)
  toolBridge(
    @Headers('x-exec-token') token: string | undefined,
    @Body() body: CodeExecutorToolBridgeDto,
  ) {
    return this.executor.handleToolBridge(token, body ?? {});
  }
}
