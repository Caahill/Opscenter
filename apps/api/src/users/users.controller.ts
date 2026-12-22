import { Body, Controller, Get, Param, Patch, Post, Query, Res } from '@nestjs/common';
import { present } from '@opshub/policy';
import {
  CreateUserInput,
  ListUsersQuery,
  StartingPasswordsInput,
  UpdateUserInput,
  type CreateUserInput as CreateUser,
  type ListUsersQuery as ListUsers,
  type StartingPasswordsInput as StartingPasswords,
  type UpdateUserInput as UpdateUser,
} from '@opshub/shared';
import { Authenticated, CurrentViewer, Requires } from '../auth/access.decorators';
import type { AuthedViewer } from '../common/request';
import { ZodPipe } from '../common/zod.pipe';
import { MeDto, StartingPasswordDto, UserDto } from '../policy/dtos';
import type { Response } from 'express';
import { sendXlsx } from '../worklog/worklog.controller';
import { startingPasswordsWorkbook } from './starting-passwords-xlsx';
import { toUserData, UsersService } from './users.service';

@Controller()
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('me')
  @Authenticated()
  async me(@CurrentViewer() viewer: AuthedViewer) {
    const { user, teamName, permissions } = await this.users.me(viewer);
    return present(MeDto, { ...toUserData(user), teamName, permissions, mustChangePassword: user.mustChangePassword });
  }

  @Get('users')
  @Requires('user.read')
  async list(@Query(new ZodPipe(ListUsersQuery)) q: ListUsers) {
    const users = await this.users.list(q.includeInactive);
    return users.map((u) => present(UserDto, toUserData(u)));
  }

  @Post('users')
  @Requires('user.manage', 'ALL')
  async create(@CurrentViewer() viewer: AuthedViewer, @Body(new ZodPipe(CreateUserInput)) body: CreateUser) {
    return present(UserDto, toUserData(await this.users.create(viewer, body)));
  }

  /** AUTH_MODE=password: a new starting password, shown once. The person must change it at sign-in. */
  @Post('users/:id/password')
  @Requires('user.manage', 'ALL')
  async startingPassword(@CurrentViewer() viewer: AuthedViewer, @Param('id') id: string) {
    return present(StartingPasswordDto, await this.users.setStartingPassword(viewer, id));
  }

  /**
   * AUTH_MODE=password: starting passwords for everyone listed who has none yet, downloaded once as
   * Excel. Not kept anywhere: only the hashes are stored.
   */
  @Post('users/starting-passwords')
  @Requires('user.manage', 'ALL')
  async startingPasswords(
    @CurrentViewer() viewer: AuthedViewer,
    @Body(new ZodPipe(StartingPasswordsInput)) body: StartingPasswords,
    @Res() res: Response,
  ) {
    const rows = await this.users.setStartingPasswords(viewer, body.userIds);
    sendXlsx(res, startingPasswordsWorkbook(rows));
  }

  @Patch('users/:id')
  @Requires('user.manage', 'ALL')
  async update(
    @CurrentViewer() viewer: AuthedViewer,
    @Param('id') id: string,
    @Body(new ZodPipe(UpdateUserInput)) body: UpdateUser,
  ) {
    return present(UserDto, toUserData(await this.users.update(viewer, id, body)));
  }
}
