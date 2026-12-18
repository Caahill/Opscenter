// Admin > Import routes: preview every file at once, then import them in order in the background.
import { Body, Controller, Get, HttpCode, Param, Post, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { ImportRunInput } from '@opshub/shared';
import { CurrentViewer, Requires } from '../auth/access.decorators';
import type { AuthedViewer } from '../common/request';
import { ZodPipe } from '../common/zod.pipe';
import type { IncomingFile } from '../projects/projects.service';
import { ImportService } from './import.service';

const MAX_FILES = 40;
const limits = { fileSize: Number(process.env.MAX_UPLOAD_MB ?? 25) * 1024 * 1024, files: MAX_FILES };
const fromForm = (body: unknown): unknown => {
  const payload = (body as { payload?: unknown } | null)?.payload;
  if (typeof payload !== 'string') return {};
  try {
    return JSON.parse(payload);
  } catch {
    return {};
  }
};

@Controller('admin/import')
export class ImportController {
  constructor(private readonly imports: ImportService) {}

  /** What each file is and what it would add. Saves nothing. */
  @Post('preview')
  @HttpCode(200)
  @Requires('data.import')
  @UseInterceptors(FilesInterceptor('files', MAX_FILES, { limits }))
  preview(@CurrentViewer() v: AuthedViewer, @UploadedFiles() files: IncomingFile[] | undefined) {
    return this.imports.preview(v, files ?? []);
  }

  /** Starts the import (staff, ClickUp, then content); poll GET admin/import/:id. */
  @Post()
  @HttpCode(202)
  @Requires('data.import')
  @UseInterceptors(FilesInterceptor('files', MAX_FILES, { limits }))
  start(@CurrentViewer() v: AuthedViewer, @Body() body: unknown, @UploadedFiles() files: IncomingFile[] | undefined) {
    return this.imports.start(v, files ?? [], new ZodPipe(ImportRunInput).transform(fromForm(body)));
  }

  @Get(':id')
  @Requires('data.import')
  job(@Param('id') id: string) {
    return this.imports.job(id);
  }
}
